/**
 * The five tests the brief requires (3.1). They read values from DATA_DIR, never hardcode them,
 * so they also run against the judges' data and the generated fake data.
 */
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Order } from "../src/types.js";
import {
  addDays, type Board, type Capacity, DATA_DIR, maxDate, oracleDistance, pricing, readJson, readMapping,
  type Roads, runOrders, withoutId,
} from "./helpers.js";

const mapping = readMapping();
const merger = mapping[0]!.effective_from;
const fuel = readJson<Board[]>(DATA_DIR, "fuel-prices.json");
const capacity = readJson<Capacity[]>(DATA_DIR, "capacity.json");
const roads = readJson<Roads>(DATA_DIR, "roads.json");
const firstDay = maxDate(fuel[0]!.effective_from, capacity[0]!.effective_from);
const old = (r: (typeof mapping)[number]) => ({ province: r.old_province, district: r.old_district, ward: r.old_ward });
const neu = (r: (typeof mapping)[number]) => ({ province: r.new_province, ward: r.new_ward });

/** Copy of DATA_DIR whose mapping starts `days` later: "as if there were no mapping" for earlier orders. */
function dataWithMergerMovedBy(days: number): string {
  const dir = mkdtempSync(join(tmpdir(), "cc4-nomerger-"));
  cpSync(DATA_DIR, dir, { recursive: true });
  const csv = readFileSync(join(dir, "mapping.csv"), "utf8");
  writeFileSync(join(dir, "mapping.csv"), csv.replaceAll(merger, addDays(merger, days)));
  return dir;
}

describe("required tests", () => {
  it("[REQ-old-price] AC-07 rule 1: an order dated before the merger prices as if there were no mapping", () => {
    // Same orders, once with the real mapping and once with the merger pushed far away (= no mapping in effect).
    const before = addDays(merger, -1);
    const orders: Order[] = mapping.flatMap((a, i) => mapping.map((b, j) => ({
      order_id: `o-${i}-${j}`, created_at: before, weight_g: 1200, from: old(a), to: old(b),
    })));
    const withMapping = orders.map((o) => pricing(runOrders([o])[0]!));
    const noMapping = orders.map((o) => pricing(runOrders([o], dataWithMergerMovedBy(3650))[0]!));
    expect(withMapping).toEqual(noMapping);
    expect(withMapping.some((q) => q.status === "quoted")).toBe(true);
  });

  it("[REQ-old-address] AC-07 rule 2: after the merger the old and the new address give the same quote", () => {
    const after = addDays(merger, 3);
    for (const a of mapping) for (const b of mapping) {
      const base = { order_id: "x", created_at: after, weight_g: 900 };
      const qOld = runOrders([{ ...base, from: old(a), to: old(b) }])[0]!;
      const qNew = runOrders([{ ...base, from: neu(a), to: neu(b) }])[0]!;
      expect(withoutId(qOld), `${a.old_ward} -> ${b.old_ward}`).toEqual(withoutId(qNew));
    }
  });

  it("[REQ-hub-fills] AC-05: a full hub pushes the next order to the next day; an exact fill stays", () => {
    // Two old addresses in the same province, different districts, before the merger => one motorbike hub.
    const pair = mapping.flatMap((a) => mapping.filter((b) => b.old_province === a.old_province && b.old_district !== a.old_district).map((b) => [a, b] as const))[0];
    expect(pair, "data needs two districts in one province").toBeDefined();
    const [a, b] = pair!;
    const day = firstDay;
    expect(day < merger, "first board must be before the merger").toBe(true);
    const board = [...capacity].reverse().find((c) => c.effective_from <= day)!;
    const kg = board.motorbike_kg_per_day[a.old_province]!;
    const mk = (id: string, g: number): Order => ({ order_id: id, created_at: day, weight_g: g, from: old(a), to: old(b) });
    const w = Math.floor(kg * 1000 * 0.4);
    const q = runOrders([mk("a", w), mk("b", w), mk("c", w)]);
    expect(q.map((x) => x.pickup_date)).toEqual([day, day, addDays(day, 1)]);
    const half = runOrders([mk("d", kg * 500), mk("e", kg * 500)]);
    expect(half.map((x) => x.pickup_date)).toEqual([day, day]);
  });

  it("[REQ-duplicate] AC-08: a repeated order_id returns the first line with duplicate=true and takes no room", () => {
    const [a, b] = [mapping[0]!, mapping[1]!];
    const o: Order = { order_id: "dup-1", created_at: firstDay, weight_g: 1500, from: old(a), to: old(b) };
    const [first, again, changed] = runOrders([o, o, { ...o, weight_g: 99_999_999 }]);
    expect(first!.duplicate).toBe(false);
    expect(again).toEqual({ ...first, duplicate: true });
    expect(changed).toEqual({ ...first, duplicate: true });
    const next: Order = { ...o, order_id: "after" };
    expect(runOrders([o, o, o, next])[3]).toEqual(runOrders([o, next])[1]);
  });

  it("[REQ-indirect-route] AC-10: distance is the shortest route, not the direct road", () => {
    const direct = new Map(roads.roads.map((r) => [[r.from, r.to].sort().join("|"), r.km]));
    const rows = mapping.filter((r, i, all) => all.findIndex((x) => x.old_province === r.old_province) === i);
    const pair = rows.flatMap((a) => rows.map((b) => [a, b] as const)).find(([a, b]) => {
      const d = oracleDistance(roads, a.old_province, b.old_province);
      const k = direct.get([a.old_province, b.old_province].sort().join("|"));
      return d !== null && k !== undefined && d < k;
    });
    expect(pair, "data needs a pair whose shortest route beats the direct road").toBeDefined();
    const [a, b] = pair!;
    const q = runOrders([{ order_id: "r", created_at: addDays(roads.effective_from, 1), weight_g: 1000, from: old(a), to: old(b) }])[0]!;
    expect(q.distance_km).toBe(oracleDistance(roads, a.old_province, b.old_province));
  });
});
