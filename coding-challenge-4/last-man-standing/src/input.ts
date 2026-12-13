// Input checks (AC-04) and how a raw order field is read.
import { type Data, isMerged } from "./data.js";
import { latestOnOrBefore } from "./dates.js";
import { normalise } from "./names.js";
import type { Address, Order, Reason } from "./types.js";

export const isWhole = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v > 0;
export const hasText = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;
/** A name field as text: anything that is not a string counts as absent. */
export const textOf = (v: unknown): string => (typeof v === "string" ? v : "");
const knownProvince = (data: Data, a: unknown): boolean =>
  typeof a === "object" && a !== null && hasText((a as Address).province) && data.provinces.has(normalise((a as Address).province));

export function checkInput(data: Data, o: Order, day: number): Reason | null {
  if (!latestOnOrBefore(data.fuel, day)) return "NO_PRICE_BOARD";
  if (!knownProvince(data, o.from) || !knownProvince(data, o.to)) return "UNKNOWN_PROVINCE";
  if (!isMerged(data, day) && ![o.from, o.to].every((a) => hasText(a.district))) return "MISSING_DISTRICT";
  if (!isWhole(o.weight_g)) return "BAD_WEIGHT";
  const dims = [o.length_cm, o.width_cm, o.height_cm].filter((d) => d !== undefined && d !== null);
  if (dims.length > 0 && (dims.length !== 3 || !dims.every(isWhole))) return "BAD_DIMENSIONS";
  return null;
}
