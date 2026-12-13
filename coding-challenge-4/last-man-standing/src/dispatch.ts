// Dispatch (AC-05, AC-06): hub, capacity and pickup day. TOO_HEAVY against the hub on the order date is the last check.
import { type Data, isMerged, type Vehicle } from "./data.js";
import { latestOnOrBefore, ruleActive } from "./dates.js";

const GRAMS_PER_KG = 1_000;

/** Owns the capacity used in this run: call it once per order, in arrival order. */
export function createDispatcher(data: Data): (vehicle: Vehicle, origin: string, grams: number, day: number) => number | "TOO_HEAVY" {
  const used = new Map<string, number>(); // "<vehicle>|<hub>|<day>" -> grams
  const fullUntil = new Map<string, number>(); // "<vehicle>|<hub>|<day>" of a full day -> a later day that may have room
  // After this day neither boards nor hubs change any more.
  const lastRuleDay = Math.max(data.capacity.at(-1)?.day ?? 0, data.mergerDay ?? 0);

  /** Hub of an order on a given day. Motorbike hubs follow provinces: from the merger, the new province. */
  const hubOn = (vehicle: Vehicle, origin: string, day: number): string => {
    if (vehicle === "truck") return data.regions.get(origin) ?? origin;
    return isMerged(data, day) ? data.provinceAfterMerger.get(origin) ?? origin : origin;
  };
  const capacityG = (vehicle: Vehicle, hub: string, day: number): number => {
    const board = latestOnOrBefore(data.capacity, day);
    return (board?.[vehicle].get(hub) ?? 0) * GRAMS_PER_KG;
  };

  /** First day at or after `day` that may still have room at this hub (full days are skipped). */
  const firstOpenDay = (slot: string, day: number): number => {
    let d = day;
    for (let next = fullUntil.get(`${slot}|${d}`); next !== undefined; next = fullUntil.get(`${slot}|${d}`)) d = next;
    if (d !== day) fullUntil.set(`${slot}|${day}`, d); // path compression
    return d;
  };

  return function dispatch(vehicle: Vehicle, origin: string, grams: number, day: number): number | "TOO_HEAVY" {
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
}
