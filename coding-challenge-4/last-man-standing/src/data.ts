// Loads every data file once (R1: every value comes from here, nothing is hard-coded).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { ruleActive, toDay } from "./dates.js";
import { normalise } from "./names.js";
import type { Lane } from "./types.js";

export type Vehicle = "motorbike" | "truck";

export interface LaneFee { first_block: number; per_extra_block: number; vehicle: Vehicle; transit_days: number }
export interface Fees {
  first_block_g: number;
  extra_block_g: number;
  lanes: Record<Lane, LaneFee>;
  fuel: Record<Vehicle, { type: string; reference_price: number }>;
  surcharge_percent_per_step: number;
  cap_percent: number;
}
export interface FuelBoard { day: number; prices: Record<string, number> }
export interface CapacityBoard { day: number; motorbike: Map<string, number>; truck: Map<string, number> }
export interface MappingRow { oldProvince: string; oldDistrict: string; oldWard: string; newProvince: string; newWard: string }
export interface NewAddress { province: string; wardKey: string; depot: string }

export interface Data {
  fees: Fees;
  fuel: FuelBoard[];
  capacity: CapacityBoard[];
  /** normalised province name -> canonical name from provinces.json */
  provinces: Map<string, string>;
  regions: Map<string, string>;
  mergerDay: number | null;
  /** key old province|district|ward (normalised) -> row */
  oldAddresses: Map<string, MappingRow>;
  /** key new province|ward (normalised) -> new address */
  newAddresses: Map<string, NewAddress>;
  /** canonical old province -> canonical new province */
  provinceAfterMerger: Map<string, string>;
  roads: { day: number; motorbikeMaxKm: number; extraDayKm: number; graph: Map<string, Map<string, number>> } | null;
}

/** From the merger date the merger rules apply (AC-06). */
export const isMerged = (data: Data, day: number): boolean => ruleActive(data.mergerDay, day);

export const addrKey = (...parts: string[]): string => parts.map(normalise).join("|");

function readJson<T>(dir: string, file: string): T {
  return JSON.parse(readFileSync(resolve(dir, file), "utf8")) as T;
}

function canonical(provinces: Map<string, string>, name: string): string {
  return provinces.get(normalise(name)) ?? name;
}

/** Minimal CSV (RFC 4180): comma-separated, double-quoted fields may hold commas and line breaks, "" is a quote. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (src[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length > 0) { row.push(cell); rows.push(row); }
  return rows;
}

export function loadData(dir: string): Data {
  const fees = readJson<Fees>(dir, "fees.json");

  const fuelRaw = readJson<({ effective_from: string } & Record<string, unknown>)[]>(dir, "fuel-prices.json");
  const fuel: FuelBoard[] = fuelRaw.map((b) => {
    const prices: Record<string, number> = {};
    for (const [k, v] of Object.entries(b)) if (typeof v === "number") prices[k] = v;
    return { day: toDay(b.effective_from), prices };
  }).sort((a, b) => a.day - b.day);

  const provinces = new Map<string, string>();
  for (const p of readJson<string[]>(dir, "provinces.json")) provinces.set(normalise(p), p);
  const regions = new Map<string, string>();
  for (const [p, r] of Object.entries(readJson<Record<string, string>>(dir, "regions.json"))) regions.set(canonical(provinces, p), normalise(r));

  const capRaw = readJson<{ effective_from: string; motorbike_kg_per_day: Record<string, number>; truck_kg_per_day: Record<string, number> }[]>(dir, "capacity.json");
  const capacity: CapacityBoard[] = capRaw.map((b) => ({
    day: toDay(b.effective_from),
    motorbike: new Map(Object.entries(b.motorbike_kg_per_day).map(([k, v]) => [canonical(provinces, k), v])),
    truck: new Map(Object.entries(b.truck_kg_per_day).map(([k, v]) => [normalise(k), v])),
  })).sort((a, b) => a.day - b.day);

  const oldAddresses = new Map<string, MappingRow>();
  const newAddresses = new Map<string, NewAddress>();
  const provinceAfterMerger = new Map<string, string>();
  let mergerDay: number | null = null;
  const records = parseCsv(readFileSync(resolve(dir, "mapping.csv"), "utf8"));
  const header = (records[0] ?? []).map((h) => h.trim());
  const col = (name: string): number => header.indexOf(name);
  for (const record of records.slice(1)) {
    const cells = record.map((c) => c.trim());
    if (cells.every((c) => c === "")) continue;
    const get = (name: string): string => cells[col(name)] ?? "";
    const row: MappingRow = {
      oldProvince: canonical(provinces, get("old_province")), oldDistrict: get("old_district"), oldWard: get("old_ward"),
      newProvince: canonical(provinces, get("new_province")), newWard: get("new_ward"),
    };
    const eff = get("effective_from");
    if (eff) mergerDay = mergerDay === null ? toDay(eff) : Math.min(mergerDay, toDay(eff));
    oldAddresses.set(addrKey(row.oldProvince, row.oldDistrict, row.oldWard), row);
    newAddresses.set(addrKey(row.newProvince, row.newWard), { province: row.newProvince, wardKey: normalise(row.newWard), depot: row.oldProvince });
    provinceAfterMerger.set(row.oldProvince, row.newProvince);
  }

  const roadsRaw = readJson<{ effective_from: string; motorbike_max_km: number; extra_day_km: number; roads: { from: string; to: string; km: number }[] } | null>(dir, "roads.json");
  let roads: Data["roads"] = null;
  if (roadsRaw) {
    const graph = new Map<string, Map<string, number>>();
    const link = (a: string, b: string, km: number): void => {
      const m = graph.get(a) ?? new Map<string, number>();
      graph.set(a, m);
      m.set(b, Math.min(km, m.get(b) ?? Infinity));
    };
    for (const r of roadsRaw.roads) {
      const a = normalise(r.from), b = normalise(r.to);
      link(a, b, r.km);
      link(b, a, r.km);
    }
    roads = { day: toDay(roadsRaw.effective_from), motorbikeMaxKm: roadsRaw.motorbike_max_km, extraDayKm: roadsRaw.extra_day_km, graph };
  }

  return { fees, fuel, capacity, provinces, regions, mergerDay, oldAddresses, newAddresses, provinceAfterMerger, roads };
}
