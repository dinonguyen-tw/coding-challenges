/** Data folder with test-owned numbers: DATA_DIR's addresses, but fees, boards and roads chosen by the test. */
import { cpSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { addDays, DATA_DIR, type MappingRow, readMapping } from "../helpers.js";

export const mapping = readMapping();
export const merger = mapping[0]!.effective_from;
export const boardDay = addDays(merger, -30);
export const oldAddr = (r: MappingRow) => ({ province: r.old_province, district: r.old_district, ward: r.old_ward });
export const newAddr = (r: MappingRow) => ({ province: r.new_province, ward: r.new_ward });

export interface Overrides {
  petrol?: number;
  firstBlock?: number;
  percentPerStep?: number;
  hubKg?: number;
  /** Spelling of the region name in capacity.json only. */
  truckKey?: (region: string) => string;
  roads?: unknown;
}

const REGION = "Vùng A";

export function dataDir(o: Overrides = {}): string {
  const dir = mkdtempSync(join(tmpdir(), "cc4-unit-"));
  cpSync(DATA_DIR, dir, { recursive: true });
  const write = (file: string, value: unknown): void => writeFileSync(join(dir, file), JSON.stringify(value));
  const provinces = [...new Set(mapping.flatMap((r) => [r.old_province, r.new_province]))];
  const lane = (vehicle: string) => ({ first_block: o.firstBlock ?? 10_000, per_extra_block: 1_000, vehicle, transit_days: 1 });
  write("fees.json", {
    first_block_g: 1_000, extra_block_g: 500,
    lanes: { LOCAL: lane("motorbike"), SAME_PROVINCE: lane("motorbike"), SAME_REGION: lane("truck"), CROSS_REGION: lane("truck") },
    fuel: { motorbike: { type: "petrol", reference_price: 20_000 }, truck: { type: "diesel", reference_price: 20_000 } },
    surcharge_percent_per_step: o.percentPerStep ?? 3, cap_percent: 9,
  });
  write("regions.json", Object.fromEntries(provinces.map((p) => [p, REGION])));
  write("fuel-prices.json", [{ effective_from: boardDay, petrol: o.petrol ?? 19_000, diesel: 19_000 }]);
  const kg = o.hubKg ?? 1_000;
  write("capacity.json", [{
    effective_from: boardDay,
    motorbike_kg_per_day: Object.fromEntries(provinces.map((p) => [p, kg])),
    truck_kg_per_day: { [(o.truckKey ?? ((r: string) => r))(REGION)]: kg },
  }]);
  write("roads.json", o.roads ?? { effective_from: addDays(merger, 3_650), motorbike_max_km: 35, extra_day_km: 500, roads: [] });
  return dir;
}
