/**
 * Property tests (fast-check). Each property runs on the real data folder AND on generated fake folders,
 * so a value copied from data/ into src/ breaks them. IDs: [PROP-*] (see spec/ac.yaml).
 */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { Order, Quote } from "../src/types.js";
import { generateFakeData } from "./gen/fake-data.js";
import { addDays, type Board, DATA_DIR, readJson, readMapping, runOrders } from "./helpers.js";

const REASONS = ["NO_PRICE_BOARD", "UNKNOWN_PROVINCE", "MISSING_DISTRICT", "BAD_WEIGHT", "BAD_DIMENSIONS", "UNKNOWN_WARD", "UNKNOWN_NEW_ADDRESS", "NO_ROUTE", "TOO_HEAVY"];
const KEYS = ["order_id", "status", "lane", "chargeable_g", "base", "surcharge", "total", "distance_km", "pickup_date", "promised_date", "duplicate", "reason"].sort();
const RUNS = Number(process.env.PROP_RUNS ?? 40);

const fakeDirs = [1, 2, 3].map((seed) => {
  const dir = mkdtempSync(join(tmpdir(), `cc4-fake-${seed}-`));
  generateFakeData(DATA_DIR, dir, { seed });
  return dir;
});
const datasets: [string, string][] = [["real", DATA_DIR], ...fakeDirs.map((d, i): [string, string] => [`fake-${i + 1}`, d])];

function orderArb(dir: string): fc.Arbitrary<Order> {
  const rows = readMapping(dir);
  const fuel = readJson<Board[]>(dir, "fuel-prices.json");
  const roads = readJson<{ effective_from: string }>(dir, "roads.json");
  const start = addDays(fuel[0]!.effective_from, -3);
  const span = Math.round((Date.parse(roads.effective_from) - Date.parse(start)) / 864e5) + 20;
  const addr = fc.tuple(fc.constantFrom(...rows), fc.boolean()).map(([r, isNew]) =>
    isNew ? { province: r.new_province, ward: r.new_ward } : { province: r.old_province, district: r.old_district, ward: r.old_ward });
  const weight = fc.oneof(fc.integer({ min: 1, max: 30_000 }), fc.constantFrom<unknown>(0, -5, 1.5, "1500", null, true, undefined));
  const dims = fc.option(fc.tuple(fc.integer({ min: 1, max: 80 }), fc.integer({ min: 1, max: 80 }), fc.integer({ min: 1, max: 80 })), { nil: undefined });
  return fc.record({ id: fc.integer({ min: 1, max: 50 }), day: fc.integer({ min: 0, max: span }), from: addr, to: addr, w: weight, d: dims })
    .map(({ id, day, from, to, w, d }) => ({
      order_id: `p-${id}`, created_at: addDays(start, day), from, to, weight_g: w,
      ...(d ? { length_cm: d[0], width_cm: d[1], height_cm: d[2] } : {}),
    }) as Order);
}

const isInt = (v: unknown): boolean => typeof v === "number" && Number.isInteger(v);

describe.each(datasets)("properties on %s data", (_name, dir) => {
  it("[PROP-output-shape] AC-04: every output has the fixed keys, integer numbers and a consistent status", () => {
    fc.assert(fc.property(fc.array(orderArb(dir), { minLength: 1, maxLength: 15 }), (orders) => {
      for (const q of runOrders(orders, dir)) {
        expect(Object.keys(q).sort()).toEqual(KEYS);
        if (q.status === "rejected") {
          expect(REASONS).toContain(q.reason);
          expect([q.lane, q.chargeable_g, q.base, q.surcharge, q.total, q.distance_km, q.pickup_date, q.promised_date]).toEqual(Array(8).fill(null));
        } else {
          expect(q.reason).toBeNull();
          for (const v of [q.chargeable_g, q.base, q.surcharge, q.total]) expect(isInt(v)).toBe(true);
          expect(q.total! % 1000).toBe(0);
          expect(q.promised_date! >= q.pickup_date!).toBe(true);
        }
      }
    }), { numRuns: RUNS });
  });

  it("[PROP-determinism] AC-09: the same input in a fresh run gives the same output", () => {
    fc.assert(fc.property(fc.array(orderArb(dir), { maxLength: 15 }), (orders) => {
      expect(runOrders(orders, dir)).toEqual(runOrders(orders, dir));
    }), { numRuns: RUNS });
  });

  it("[PROP-duplicate] AC-08: duplicates echo the first line and take no capacity", () => {
    fc.assert(fc.property(fc.array(orderArb(dir), { minLength: 1, maxLength: 15 }), (orders) => {
      const out = runOrders(orders, dir);
      const first = new Map<string, Quote>();
      out.forEach((q, i) => {
        const id = orders[i]!.order_id;
        if (first.has(id)) expect(q).toEqual({ ...first.get(id)!, duplicate: true });
        else { expect(q.duplicate).toBe(false); first.set(id, q); }
      });
      const unique = orders.filter((o, i) => orders.findIndex((x) => x.order_id === o.order_id) === i);
      expect(runOrders(unique, dir)).toEqual(out.filter((q) => !q.duplicate));
    }), { numRuns: RUNS });
  });
});
