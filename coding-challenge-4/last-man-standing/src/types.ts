// Public contract of the engine. Shape is fixed by brief 2.7. Do not change field names.
export type Reason =
  | "NO_PRICE_BOARD" | "UNKNOWN_PROVINCE" | "MISSING_DISTRICT" | "BAD_WEIGHT" | "BAD_DIMENSIONS"
  | "UNKNOWN_WARD" | "UNKNOWN_NEW_ADDRESS" | "NO_ROUTE" | "TOO_HEAVY";

export type Lane = "LOCAL" | "SAME_PROVINCE" | "SAME_REGION" | "CROSS_REGION";

export interface Address { province: string; district?: string | null; ward?: string | null }

export interface Order {
  order_id: string;
  created_at: string;
  from: Address;
  to: Address;
  weight_g?: unknown;
  length_cm?: unknown;
  width_cm?: unknown;
  height_cm?: unknown;
}

export interface Quote {
  order_id: string;
  status: "quoted" | "rejected";
  lane: Lane | null;
  chargeable_g: number | null;
  base: number | null;
  surcharge: number | null;
  total: number | null;
  distance_km: number | null;
  pickup_date: string | null;
  promised_date: string | null;
  duplicate: boolean;
  reason: Reason | null;
}

export interface Engine {
  /** Quote one order. Orders are processed in arrival order; the engine keeps run state (capacity, seen ids). */
  quote(order: Order): Quote;
  /** The reason quote() would reject the order for at the input and address steps, or null. Pure: no run state. */
  check(order: Order): Reason | null;
}
