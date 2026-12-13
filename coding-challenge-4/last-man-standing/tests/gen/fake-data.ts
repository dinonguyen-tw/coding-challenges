/**
 * Fake data generator. Writes a new data folder derived from a base folder, keeping every promise of brief 2.1:
 * - all dates (boards, merger, roads) shift by the same number of days
 * - fees, block sizes, fuel references and road km are scaled; capacities scaled by one factor (never lowers a hub later)
 * Use: catches literals copied from data/ into src/ (judges use their own data folder).
 * Used by tests/property.test.ts (3 seeds per run).
 */
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { addDays } from "../helpers.js";

function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

export interface FakeOptions { seed: number; shiftDays?: number }

export function generateFakeData(baseDir: string, outDir: string, opts: FakeOptions): { shiftDays: number } {
  const r = rng(opts.seed);
  const shift = opts.shiftDays ?? Math.floor(r() * 400) - 200;
  const pick = (lo: number, hi: number): number => lo + Math.floor(r() * (hi - lo + 1));
  const round = (v: number, to: number): number => Math.max(to, Math.round(v / to) * to);
  mkdirSync(outDir, { recursive: true });
  const read = (f: string): any => JSON.parse(readFileSync(resolve(baseDir, f), "utf8")); // eslint-disable-line @typescript-eslint/no-explicit-any
  const write = (f: string, v: unknown): void => writeFileSync(resolve(outDir, f), JSON.stringify(v, null, 2));

  const fees = read("fees.json");
  const feeK = pick(7, 14) / 10;
  fees.first_block_g = round(fees.first_block_g * pick(5, 20) / 10, 100);
  fees.extra_block_g = round(fees.extra_block_g * pick(5, 20) / 10, 100);
  for (const lane of Object.values(fees.lanes) as { first_block: number; per_extra_block: number; transit_days: number }[]) {
    lane.first_block = round(lane.first_block * feeK, 1000);
    lane.per_extra_block = round(lane.per_extra_block * feeK, 500);
    lane.transit_days += pick(0, 1);
  }
  const refShift = pick(-2, 2) * 1000;
  for (const f of Object.values(fees.fuel) as { reference_price: number }[]) f.reference_price += refShift;
  fees.surcharge_percent_per_step = pick(1, 5);
  fees.cap_percent = fees.surcharge_percent_per_step * pick(2, 6);
  write("fees.json", fees);

  const fuel = read("fuel-prices.json");
  for (const b of fuel) b.effective_from = addDays(b.effective_from, shift);
  write("fuel-prices.json", fuel);

  const capK = pick(8, 20) / 10;
  const cap = read("capacity.json");
  for (const b of cap) {
    b.effective_from = addDays(b.effective_from, shift);
    for (const g of [b.motorbike_kg_per_day, b.truck_kg_per_day]) for (const k of Object.keys(g)) g[k] = Math.ceil(g[k] * capK);
  }
  write("capacity.json", cap);

  const roads = read("roads.json");
  roads.effective_from = addDays(roads.effective_from, shift);
  roads.motorbike_max_km = pick(20, 80);
  roads.extra_day_km = pick(200, 700);
  for (const x of roads.roads) x.km = Math.max(1, Math.round(x.km * pick(8, 12) / 10));
  write("roads.json", roads);

  const csv = readFileSync(resolve(baseDir, "mapping.csv"), "utf8").trim().split(/\r?\n/);
  writeFileSync(resolve(outDir, "mapping.csv"), [csv[0], ...csv.slice(1).map((l) => {
    const cells = l.split(",");
    cells[cells.length - 1] = addDays(cells[cells.length - 1]!.trim(), shift);
    return cells.join(",");
  })].join("\n") + "\n");

  for (const f of ["provinces.json", "regions.json"]) copyFileSync(resolve(baseDir, f), resolve(outDir, f));
  return { shiftDays: shift };
}

if (process.argv[1]?.endsWith("fake-data.ts")) {
  const [base, out, seed] = process.argv.slice(2);
  console.log(generateFakeData(base!, out!, { seed: Number(seed ?? 1) }));
}
