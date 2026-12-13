import { cpSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createEngine } from "../../src/engine.js";
import { DATA_DIR, oracleDistance, readJson, type Roads } from "../helpers.js";

/** The team's own road map for the 63 old provinces (brief 3.3), built by tools/roads. */
const DIR = "tools/roads";
const roads = (): Roads => readJson<Roads>(DIR, "roads.json");
const provinces = readJson<string[]>(DATA_DIR, "provinces.json");

describe("own road map", () => {
  it("[UNIT-roads-63] AC-10: joins all 63 provinces, names as in provinces.json, one road per pair", () => {
    const r = roads();
    expect([...new Set(r.roads.flatMap((x) => [x.from, x.to]))].sort()).toEqual([...provinces].sort());
    expect(new Set(r.roads.map((x) => [x.from, x.to].sort().join("|"))).size).toBe(r.roads.length);
    expect(r.roads.every((x) => x.from !== x.to && Number.isInteger(x.km) && x.km > 0)).toBe(true);
    expect(provinces.filter((p) => oracleDistance(r, "Hà Nội", p) === null)).toEqual([]);
  });

  it("[UNIT-roads-sane] AC-10: known distances are plausible and the engine reads the map", () => {
    const r = roads();
    const north = oracleDistance(r, "Hà Nội", "Hồ Chí Minh")!;
    // Highway 1 is about 1,700 km; a shorter route has left the country through Laos and Cambodia.
    expect(north).toBeGreaterThan(1_600);
    expect(north).toBeLessThan(1_900);
    expect(oracleDistance(r, "Hồ Chí Minh", "Bình Dương")!).toBeLessThan(60);

    const dir = mkdtempSync(join(tmpdir(), "cc4-roads-"));
    cpSync(DATA_DIR, dir, { recursive: true });
    cpSync(join(DIR, "roads.json"), join(dir, "roads.json"));
    expect(() => createEngine(dir)).not.toThrow();
  });
});
