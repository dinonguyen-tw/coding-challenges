import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createEngine } from "../src/engine.js";
import type { Order, Quote } from "../src/types.js";

/** Data folder under test. make passes DATA_DIR; fallback ./data then ../data (challenge folder). */
export const DATA_DIR = resolve(process.env.DATA_DIR ?? (existsSync("data") ? "data" : "../data"));
export const EXAMPLES = resolve(process.env.EXAMPLES ?? (existsSync("examples") ? "examples/worked-examples.json" : "../examples/worked-examples.json"));

/** Fresh engine = empty hubs, no seen ids. */
export function runOrders(orders: Order[], dataDir = DATA_DIR): Quote[] {
  const engine = createEngine(dataDir);
  return orders.map((o) => engine.quote(o));
}

export const readJson = <T>(dir: string, file: string): T => JSON.parse(readFileSync(resolve(dir, file), "utf8")) as T;

export interface MappingRow { old_province: string; old_district: string; old_ward: string; new_province: string; new_ward: string; effective_from: string }
export function readMapping(dir = DATA_DIR): MappingRow[] {
  const [header, ...rows] = readFileSync(resolve(dir, "mapping.csv"), "utf8").trim().split(/\r?\n/);
  const keys = header!.split(",") as (keyof MappingRow)[];
  return rows.map((r) => Object.fromEntries(r.split(",").map((v, i) => [keys[i], v.trim()])) as unknown as MappingRow);
}

export interface Board { effective_from: string }
export interface Roads { effective_from: string; motorbike_max_km: number; extra_day_km: number; roads: { from: string; to: string; km: number }[] }
export interface Capacity extends Board { motorbike_kg_per_day: Record<string, number>; truck_kg_per_day: Record<string, number> }

export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export const maxDate = (...ds: string[]): string => ds.reduce((a, b) => (a > b ? a : b));

/** Independent test oracle for shortest route (kept separate from src on purpose). */
export function oracleDistance(roads: Roads, a: string, b: string): number | null {
  const dist = new Map<string, number>([[a, 0]]);
  const done = new Set<string>();
  for (;;) {
    let cur: string | null = null;
    for (const [k, v] of dist) if (!done.has(k) && (cur === null || v < dist.get(cur)!)) cur = k;
    if (cur === null) return null;
    if (cur === b) return dist.get(cur)!;
    done.add(cur);
    for (const r of roads.roads) {
      const next = r.from === cur ? r.to : r.to === cur ? r.from : null;
      if (next && !done.has(next) && dist.get(cur)! + r.km < (dist.get(next) ?? Infinity)) dist.set(next, dist.get(cur)! + r.km);
    }
  }
}

export const withoutId = (q: Quote): Omit<Quote, "order_id"> => { const { order_id: _id, ...rest } = q; void _id; return rest; };
export const PRICING_FIELDS = ["status", "lane", "chargeable_g", "base", "surcharge", "total", "distance_km", "reason"] as const;
export const pricing = (q: Quote): Partial<Quote> => Object.fromEntries(PRICING_FIELDS.map((k) => [k, q[k]]));
