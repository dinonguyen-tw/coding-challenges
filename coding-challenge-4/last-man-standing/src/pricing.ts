// Pricing steps, in order: lane (AC-01), chargeable weight and base fee (AC-02), surcharge and total (AC-03).
import type { Place } from "./address.js";
import type { Data, Fees, Vehicle } from "./data.js";
import { latestOnOrBefore } from "./dates.js";
import { isWhole } from "./input.js";
import type { Lane, Order } from "./types.js";

// Fixed by the brief (not data): volume divisor, money step for fuel and total rounding, percent base.
const VOLUME_DIVISOR = 5;
const VND_STEP = 1_000;
const PERCENT = 100;

// ---- 3. lane (AC-01): district before the merger, ward from it (Place.local holds the right one) ----
export function laneOf(data: Data, from: Place, to: Place): Lane {
  if (from.province !== to.province) {
    const a = data.regions.get(from.province), b = data.regions.get(to.province);
    return a !== undefined && b !== undefined && a === b ? "SAME_REGION" : "CROSS_REGION";
  }
  return from.local === to.local ? "LOCAL" : "SAME_PROVINCE";
}

// ---- 4. chargeable weight and base fee (AC-02) ----
export function chargeableWeight(o: Order): number {
  const w = o.weight_g as number;
  if (!isWhole(o.length_cm)) return w;
  const volume = Math.ceil(((o.length_cm) * (o.width_cm as number) * (o.height_cm as number)) / VOLUME_DIVISOR);
  return Math.max(w, volume);
}

export function baseFee(fees: Fees, lane: Lane, grams: number): number {
  const f = fees.lanes[lane];
  const extra = grams > fees.first_block_g ? Math.ceil((grams - fees.first_block_g) / fees.extra_block_g) : 0;
  return f.first_block + extra * f.per_extra_block;
}

// ---- 5. surcharge and total (AC-03) ----
export function surcharge(data: Data, vehicle: Vehicle, base: number, day: number): number {
  const fuel = data.fees.fuel[vehicle];
  const price = latestOnOrBefore(data.fuel, day)!.prices[fuel.type] ?? 0;
  const steps = price > fuel.reference_price ? Math.floor((price - fuel.reference_price) / VND_STEP) : 0;
  const percent = Math.min(steps * data.fees.surcharge_percent_per_step, data.fees.cap_percent);
  return Math.floor((base * percent) / PERCENT);
}

export const roundTotal = (v: number): number => Math.floor((v + VND_STEP / 2) / VND_STEP) * VND_STEP;
