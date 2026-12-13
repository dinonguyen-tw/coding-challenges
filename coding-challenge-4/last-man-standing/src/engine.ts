// The pipeline and the run state. Each step lives in its own module; this file only calls them in order.
import { type Place, toPlace } from "./address.js";
import { loadData } from "./data.js";
import { toDay, toIso } from "./dates.js";
import { checkInput } from "./input.js";
import { createDispatcher } from "./dispatch.js";
import { baseFee, chargeableWeight, laneOf, roundTotal, surcharge } from "./pricing.js";
import { createRouter } from "./route.js";
import type { Engine, Order, Quote, Reason } from "./types.js";

export { normalise } from "./names.js";

export function createEngine(dataDir: string): Engine {
  const data = loadData(dataDir);
  const seen = new Map<string, Quote>();
  const routeOf = createRouter(data);
  const dispatch = createDispatcher(data);

  const reject = (order_id: string, reason: Reason): Quote => ({
    order_id, status: "rejected", lane: null, chargeable_g: null, base: null, surcharge: null, total: null,
    distance_km: null, pickup_date: null, promised_date: null, duplicate: false, reason,
  });

  /** Steps 1-2 (input checks, addresses by date): pure, shared by quote() and check(). */
  function readOrder(o: Order): { day: number; from: Place; to: Place } | Reason {
    const day = typeof o.created_at === "string" ? toDay(o.created_at) : NaN;
    const bad = checkInput(data, o, day);
    if (bad) return bad;
    const from = toPlace(data, o.from, day);
    if (typeof from === "string") return from;
    const to = toPlace(data, o.to, day);
    if (typeof to === "string") return to;
    return { day, from, to };
  }

  // ---- the pipeline: only calls the steps in order ----
  function price(o: Order): Quote {
    const read = readOrder(o);
    if (typeof read === "string") return reject(o.order_id, read);
    const { day, from, to } = read;

    const lane = laneOf(data, from, to);
    const route = routeOf(lane, from, to, day);
    if (route === "NO_ROUTE") return reject(o.order_id, route);

    const grams = chargeableWeight(o);
    const base = baseFee(data.fees, lane, grams);
    const sur = surcharge(data, route.vehicle, base, day);
    const total = roundTotal(base + sur);

    const pickup = dispatch(route.vehicle, from.province, grams, day);
    if (pickup === "TOO_HEAVY") return reject(o.order_id, pickup);

    return {
      order_id: o.order_id, status: "quoted", lane, chargeable_g: grams, base, surcharge: sur, total,
      distance_km: route.km, pickup_date: toIso(pickup),
      promised_date: toIso(pickup + data.fees.lanes[lane].transit_days + route.extraDays),
      duplicate: false, reason: null,
    };
  }

  return {
    check(o: Order): Reason | null {
      const read = readOrder(o);
      return typeof read === "string" ? read : null;
    },
    quote(order: Order): Quote {
      const first = seen.get(order.order_id);
      if (first) return { ...first, duplicate: true };
      const q = price(order);
      seen.set(order.order_id, q);
      return q;
    },
  };
}
