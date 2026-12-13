import { addrKey, type Data, type Fees, loadData, type Vehicle } from "./data.js";
import { latestOnOrBefore, ruleActive, toDay, toIso } from "./dates.js";
import { normalise } from "./names.js";
import type { Address, Engine, Lane, Order, Quote, Reason } from "./types.js";

export { normalise } from "./names.js";

// Fixed by the brief (not data): volume divisor, money step for fuel and total rounding, percent base.
const VOLUME_DIVISOR = 5;
const VND_STEP = 1_000;
const PERCENT = 100;
const GRAMS_PER_KG = 1_000;

/** An address after the merger-day conversion: what the lane, hub and depot need. */
interface Place { province: string; local: string; depot: string }

const isWhole = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v > 0;
const hasText = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;
/** A name field as text: anything that is not a string counts as absent. */
const textOf = (v: unknown): string => (typeof v === "string" ? v : "");
const isMerged = (data: Data, day: number): boolean => ruleActive(data.mergerDay, day);
const knownProvince = (data: Data, a: unknown): boolean =>
  typeof a === "object" && a !== null && hasText((a as Address).province) && data.provinces.has(normalise((a as Address).province));

// ---- 1. input checks (AC-04): each check on both addresses before the next ----
function checkInput(data: Data, o: Order, day: number): Reason | null {
  if (!latestOnOrBefore(data.fuel, day)) return "NO_PRICE_BOARD";
  if (!knownProvince(data, o.from) || !knownProvince(data, o.to)) return "UNKNOWN_PROVINCE";
  if (!isMerged(data, day) && ![o.from, o.to].every((a) => hasText(a.district))) return "MISSING_DISTRICT";
  if (!isWhole(o.weight_g)) return "BAD_WEIGHT";
  const dims = [o.length_cm, o.width_cm, o.height_cm].filter((d) => d !== undefined && d !== null);
  if (dims.length > 0 && (dims.length !== 3 || !dims.every(isWhole))) return "BAD_DIMENSIONS";
  return null;
}

// ---- 2. addresses by date (AC-06): before the merger no conversion; from it, every address becomes a new address ----
function toPlace(data: Data, a: Address, day: number): Place | Reason {
  const province = data.provinces.get(normalise(a.province))!;
  if (!isMerged(data, day)) return { province, local: normalise(textOf(a.district)), depot: province };
  if (hasText(a.district)) {
    const row = data.oldAddresses.get(addrKey(province, a.district, textOf(a.ward)));
    if (!row) return "UNKNOWN_WARD";
    return { province: row.newProvince, local: normalise(row.newWard), depot: row.oldProvince };
  }
  const neu = data.newAddresses.get(addrKey(province, textOf(a.ward)));
  if (!neu) return "UNKNOWN_NEW_ADDRESS";
  return { province: neu.province, local: neu.wardKey, depot: neu.depot };
}

// ---- 3. lane (AC-01): district before the merger, ward from it (Place.local holds the right one) ----
function laneOf(data: Data, from: Place, to: Place): Lane {
  if (from.province !== to.province) {
    const a = data.regions.get(from.province), b = data.regions.get(to.province);
    return a !== undefined && b !== undefined && a === b ? "SAME_REGION" : "CROSS_REGION";
  }
  return from.local === to.local ? "LOCAL" : "SAME_PROVINCE";
}

// ---- 4. chargeable weight and base fee (AC-02) ----
function chargeableWeight(o: Order): number {
  const w = o.weight_g as number;
  if (!isWhole(o.length_cm)) return w;
  const volume = Math.ceil(((o.length_cm) * (o.width_cm as number) * (o.height_cm as number)) / VOLUME_DIVISOR);
  return Math.max(w, volume);
}

function baseFee(fees: Fees, lane: Lane, grams: number): number {
  const f = fees.lanes[lane];
  const extra = grams > fees.first_block_g ? Math.ceil((grams - fees.first_block_g) / fees.extra_block_g) : 0;
  return f.first_block + extra * f.per_extra_block;
}

// ---- 5. surcharge and total (AC-03) ----
function surcharge(data: Data, vehicle: Vehicle, base: number, day: number): number {
  const fuel = data.fees.fuel[vehicle];
  const price = latestOnOrBefore(data.fuel, day)!.prices[fuel.type] ?? 0;
  const steps = price > fuel.reference_price ? Math.floor((price - fuel.reference_price) / VND_STEP) : 0;
  const percent = Math.min(steps * data.fees.surcharge_percent_per_step, data.fees.cap_percent);
  return Math.floor((base * percent) / PERCENT);
}

const roundTotal = (v: number): number => Math.floor((v + VND_STEP / 2) / VND_STEP) * VND_STEP;

// ---- 6. distance (AC-10): shortest route between depots, cached per pair ----
function shortestRoute(graph: Map<string, Map<string, number>>, a: string, b: string): number | null {
  if (a === b) return 0;
  if (!graph.has(a) || !graph.has(b)) return null;
  const dist = new Map<string, number>([[a, 0]]);
  const done = new Set<string>();
  for (;;) {
    let cur: string | null = null;
    for (const [k, v] of dist) if (!done.has(k) && (cur === null || v < dist.get(cur)!)) cur = k;
    if (cur === null) return null;
    if (cur === b) return dist.get(cur)!;
    done.add(cur);
    for (const [next, km] of graph.get(cur) ?? []) {
      const d = dist.get(cur)! + km;
      if (!done.has(next) && d < (dist.get(next) ?? Infinity)) dist.set(next, d);
    }
  }
}

// ---- engine: pipeline + run state (capacity used, first output per order_id) ----
export function createEngine(dataDir: string): Engine {
  const data = loadData(dataDir);
  const seen = new Map<string, Quote>();
  const used = new Map<string, number>(); // "<vehicle>|<hub>|<day>" -> grams
  const fullUntil = new Map<string, number>(); // "<vehicle>|<hub>|<day>" of a full day -> a later day that may have room
  const routes = new Map<string, number | null>();
  // After this day neither boards nor hubs change any more.
  const lastRuleDay = Math.max(data.capacity.at(-1)?.day ?? 0, data.mergerDay ?? 0);

  const distance = (a: string, b: string): number | null => {
    const key = a < b ? `${a}|${b}` : `${b}|${a}`;
    if (!routes.has(key)) routes.set(key, shortestRoute(data.roads!.graph, normalise(a), normalise(b)));
    return routes.get(key)!;
  };

  /** Hub of an order on a given day. Motorbike hubs follow provinces: from the merger, the new province. */
  const hubOn = (vehicle: Vehicle, origin: string, day: number): string => {
    if (vehicle === "truck") return data.regions.get(origin) ?? origin;
    return isMerged(data, day) ? data.provinceAfterMerger.get(origin) ?? origin : origin;
  };
  const capacityG = (vehicle: Vehicle, hub: string, day: number): number => {
    const board = latestOnOrBefore(data.capacity, day);
    return (board?.[vehicle].get(hub) ?? 0) * GRAMS_PER_KG;
  };

  const reject = (order_id: string, reason: Reason): Quote => ({
    order_id, status: "rejected", lane: null, chargeable_g: null, base: null, surcharge: null, total: null,
    distance_km: null, pickup_date: null, promised_date: null, duplicate: false, reason,
  });

  interface Route { vehicle: Vehicle; km: number | null; extraDays: number }

  // ---- distance and vehicle (AC-10): from the roads date, the distance picks the vehicle and adds days ----
  function routeOf(lane: Lane, from: Place, to: Place, day: number): Route | "NO_ROUTE" {
    if (!data.roads || !ruleActive(data.roads.day, day)) return { vehicle: data.fees.lanes[lane].vehicle, km: null, extraDays: 0 };
    const km = distance(from.depot, to.depot);
    if (km === null) return "NO_ROUTE";
    return {
      vehicle: km <= data.roads.motorbikeMaxKm ? "motorbike" : "truck",
      km,
      extraDays: Math.floor(km / data.roads.extraDayKm),
    };
  }

  /** First day at or after `day` that may still have room at this hub (full days are skipped). */
  const firstOpenDay = (slot: string, day: number): number => {
    let d = day;
    for (let next = fullUntil.get(`${slot}|${d}`); next !== undefined; next = fullUntil.get(`${slot}|${d}`)) d = next;
    if (d !== day) fullUntil.set(`${slot}|${day}`, d); // path compression
    return d;
  };

  // ---- dispatch (AC-05): TOO_HEAVY against the hub on the order date (last check), then the first day with room ----
  function dispatch(vehicle: Vehicle, origin: string, grams: number, day: number): number | "TOO_HEAVY" {
    if (grams > capacityG(vehicle, hubOn(vehicle, origin, day), day)) return "TOO_HEAVY";
    let pickup = day;
    for (;;) {
      const hub = hubOn(vehicle, origin, pickup);
      const slot = `${vehicle}|${hub}`;
      const open = firstOpenDay(slot, pickup);
      // The hub may change on the merger day, so never jump over it with the old hub's cursor.
      const crossesMerger = data.mergerDay !== null && !isMerged(data, pickup) && ruleActive(data.mergerDay, open);
      if (open !== pickup) { pickup = crossesMerger ? data.mergerDay! : open; continue; }
      const key = `${slot}|${pickup}`;
      const now = used.get(key) ?? 0;
      const cap = capacityG(vehicle, hub, pickup);
      if (now + grams <= cap) {
        used.set(key, now + grams);
        if (now + grams >= cap) fullUntil.set(key, pickup + 1);
        return pickup;
      }
      if (now >= cap) fullUntil.set(key, pickup + 1);
      if (ruleActive(lastRuleDay, pickup) && grams > cap) return "TOO_HEAVY"; // no later day can ever fit
      pickup++;
    }
  }

  // ---- the pipeline: only calls the steps in order ----
  function price(o: Order): Quote {
    const day = typeof o.created_at === "string" ? toDay(o.created_at) : NaN;
    const bad = checkInput(data, o, day);
    if (bad) return reject(o.order_id, bad);

    const from = toPlace(data, o.from, day);
    if (typeof from === "string") return reject(o.order_id, from);
    const to = toPlace(data, o.to, day);
    if (typeof to === "string") return reject(o.order_id, to);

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
    quote(order: Order): Quote {
      const first = seen.get(order.order_id);
      if (first) return { ...first, duplicate: true };
      const q = price(order);
      seen.set(order.order_id, q);
      return q;
    },
  };
}
