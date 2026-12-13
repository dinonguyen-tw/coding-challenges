import type { Engine, Order, Quote } from "./types.js";

// STUB. Replace through scripts/rule-change.sh (one AC at a time).
// Contract: createEngine loads every data file once from dataDir; quote() never reads the clock.
export function createEngine(dataDir: string): Engine {
  void dataDir;
  return {
    quote(order: Order): Quote {
      return {
        order_id: order.order_id, status: "rejected", lane: null, chargeable_g: null, base: null,
        surcharge: null, total: null, distance_km: null, pickup_date: null, promised_date: null,
        duplicate: false, reason: "NO_PRICE_BOARD",
      };
    },
  };
}
