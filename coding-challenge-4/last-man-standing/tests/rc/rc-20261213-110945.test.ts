/** AC-01: lane from two addresses, one name-normalising function. All values come from DATA_DIR. */
import { describe, expect, it } from "vitest";
import * as engineModule from "../../src/engine.js";
import type { Address, Order } from "../../src/types.js";
import { addDays, DATA_DIR, readJson, readMapping, runOrders } from "../helpers.js";

const mapping = readMapping();
const merger = mapping[0]!.effective_from;
const before = addDays(merger, -1);
const regions = readJson<Record<string, string>>(DATA_DIR, "regions.json");
const normalise = (engineModule as unknown as { normalise: (s: string) => string }).normalise;

const lane = (created_at: string, from: Address, to: Address): string | null =>
  runOrders([{ order_id: "x", created_at, weight_g: 1000, from, to } as Order])[0]!.lane;
const oldAddr = (r: (typeof mapping)[number]): Address => ({ province: r.old_province, district: r.old_district, ward: r.old_ward });
const newAddr = (r: (typeof mapping)[number]): Address => ({ province: r.new_province, ward: r.new_ward });

const sameDistrictPair = (() => {
  for (const a of mapping) for (const b of mapping)
    if (a.old_province === b.old_province && a.old_district === b.old_district && a.old_ward !== b.old_ward) return [a, b] as const;
  return undefined;
})();
const sameNewProvDiffWard = (() => {
  for (const a of mapping) for (const b of mapping)
    if (a.new_province === b.new_province && a.new_ward !== b.new_ward) return [a, b] as const;
  return undefined;
})();
const quanRow = mapping.find((r) => /^Quận /.test(r.old_district));
const provs = Object.keys(regions);
const sameRegionPair = (() => {
  for (const a of provs) for (const b of provs) if (a !== b && regions[a] === regions[b]) return [a, b] as const;
  return undefined;
})();
const crossRegionPair = (() => {
  for (const a of provs) for (const b of provs) if (regions[a] !== regions[b]) return [a, b] as const;
  return undefined;
})();

describe("AC-01 name normalising", () => {
  it("[RC-rc-20261213-110945-1] Quận 1, Q.1, Q. 1, q 1 and messy spacing all normalise to the same name", () => {
    expect(typeof normalise).toBe("function");
    const out = ["Quận 1", "Q.1", "Q. 1", "q 1", "  QUẬN   1 "].map(normalise);
    expect(new Set(out).size).toBe(1);
    expect(out[0]).toBe("1");
  });
  it("[RC-rc-20261213-110945-2] decomposed and composed Unicode normalise to the same name", () => {
    const composed = "Phường Bến Nghé".normalize("NFC");
    expect(normalise(composed.normalize("NFD"))).toBe(normalise(composed));
  });
  it("[RC-rc-20261213-110945-3] H is not stripped from Huế or HCM, and a prefix needs a dot or space after it", () => {
    expect(normalise("Huế")).toBe("huế");
    expect(normalise("HCM")).toBe("hcm");
    expect(normalise("Quận1x")).not.toBe(normalise("Quận 1"));
    expect(normalise("Quận1x")).toBe("quận1x");
  });
  it("[RC-rc-20261213-110945-4] only one leading prefix is dropped", () => {
    expect(normalise("TP. Q. 1")).toBe("q. 1");
    expect(normalise("Thành phố Hà Nội")).toBe("hà nội");
  });
});

describe("AC-01 lane", () => {
  it("[RC-rc-20261213-110945-5] before the merger, same district with different wards is LOCAL, even if the district is written Q. / q", () => {
    expect(sameDistrictPair).toBeDefined();
    const [a, b] = sameDistrictPair!;
    expect(lane(before, oldAddr(a), oldAddr(b))).toBe("LOCAL");
    expect(quanRow).toBeDefined();
    const alt = { ...oldAddr(quanRow!), district: quanRow!.old_district.replace(/^Quận /, "q ") };
    expect(lane(before, oldAddr(quanRow!), alt)).toBe("LOCAL");
  });
  it("[RC-rc-20261213-110945-6] on the merger date, same province with different wards is SAME_PROVINCE, not LOCAL", () => {
    expect(sameNewProvDiffWard).toBeDefined();
    const [a, b] = sameNewProvDiffWard!;
    expect(lane(merger, newAddr(a), newAddr(b))).toBe("SAME_PROVINCE");
  });
  it("[RC-rc-20261213-110945-7] on the merger date, same province and same ward written differently is LOCAL", () => {
    const r = mapping[0]!;
    const to = { province: `tp. ${r.new_province}`, ward: `  ${r.new_ward.toUpperCase()} ` };
    expect(lane(merger, newAddr(r), to)).toBe("LOCAL");
  });
  it("[RC-rc-20261213-110945-8] a prefix not followed by dot or space is not stripped, so districts differ: SAME_PROVINCE", () => {
    expect(quanRow).toBeDefined();
    const a = oldAddr(quanRow!);
    expect(lane(before, a, { ...a, district: "Quận1x" })).toBe("SAME_PROVINCE");
  });
  it("[RC-rc-20261213-110945-9] different provinces: SAME_REGION when regions match, CROSS_REGION otherwise (before and after merger)", () => {
    expect(sameRegionPair).toBeDefined();
    expect(crossRegionPair).toBeDefined();
    // Before the merger any district works (no conversion, ward unused).
    const addr = (p: string): Address => ({ province: p, district: "D1", ward: "W1" });
    expect(lane(before, addr(sameRegionPair![0]), addr(sameRegionPair![1]))).toBe("SAME_REGION");
    expect(lane(before, addr(crossRegionPair![0]), addr(crossRegionPair![1]))).toBe("CROSS_REGION");
    // From the merger an address must be a mapping row (AC-06), so use real rows of two different new provinces.
    const rowPair = (sameRegion: boolean) => {
      for (const a of mapping) for (const b of mapping)
        if (a.new_province !== b.new_province && regions[a.new_province] !== undefined && regions[b.new_province] !== undefined
          && (regions[a.new_province] === regions[b.new_province]) === sameRegion) return [a, b] as const;
      return undefined;
    };
    const same = rowPair(true);
    const cross = rowPair(false);
    expect(same).toBeDefined();
    expect(cross).toBeDefined();
    expect(lane(merger, oldAddr(same![0]), newAddr(same![1]))).toBe("SAME_REGION");
    expect(lane(merger, oldAddr(cross![0]), newAddr(cross![1]))).toBe("CROSS_REGION");
  });
  it("[RC-rc-20261213-110945-10] a province prefix is ignored: 'TP. <province>' is the same province, so never a different-province lane", () => {
    const p = mapping[0]!.old_province;
    const l = lane(before, { province: p, district: "D1" }, { province: `TP. ${p}`, district: "d1" });
    expect(l).toBe("LOCAL");
  });
  it("[RC-rc-20261213-110945-11] an abbreviation (HCM) is not the same province as Hồ Chí Minh: lane is never LOCAL or SAME_PROVINCE", () => {
    const l = lane(before, { province: "Hồ Chí Minh", district: "Quận 1" }, { province: "HCM", district: "Quận 1" });
    expect(l).not.toBe("LOCAL");
    expect(l).not.toBe("SAME_PROVINCE");
  });
});
