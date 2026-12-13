/**
 * HOLDOUT. Agents cannot read this folder (see .claude/settings.json). Humans add tests here
 * that the coder agent must pass without seeing them. Keep them data-driven.
 */
import { describe, expect, it } from "vitest";
import { addDays, readMapping, runOrders, withoutId } from "../helpers.js";

// Strip one leading prefix the way brief 2.2 says, so variants are built from the bare name ("Quận 1" -> "1").
const PREFIX = /^(tỉnh|thành phố|tp|quận|q|huyện|h|thị xã|tx|phường|p|xã|x|thị trấn|tt)(\.\s*|\s+)/iu;
const bare = (name: string): string => name.normalize("NFC").trim().replace(PREFIX, "");
const prefixed = (name: string, kind: "province" | "district"): string[] => {
  const b = bare(name);
  const p = { province: ["Tỉnh ", "Thành phố ", "TP.", "tp ", "TP. "], district: ["Quận ", "Q.", "Q. ", "q ", "Huyện ", "H. "] }[kind];
  return [name, ...p.map((x) => x + b), `  ${name.toUpperCase().replace(" ", "   ")}  `, name.normalize("NFD")];
};

describe("holdout: names", () => {
  it("[HO-names] AC-01: prefix, case, spacing and NFD variants give the same quote", () => {
    const [a, b] = [readMapping()[1]!, readMapping()[2]!];
    const day = addDays(a.effective_from, -1);
    const base = runOrders([{ order_id: "n", created_at: day, weight_g: 1000,
      from: { province: a.old_province, district: a.old_district, ward: a.old_ward },
      to: { province: b.old_province, district: b.old_district, ward: b.old_ward } }])[0]!;
    for (const prov of prefixed(a.old_province, "province")) for (const dist of prefixed(a.old_district, "district")) {
      const q = runOrders([{ order_id: "n", created_at: day, weight_g: 1000,
        from: { province: prov, district: dist, ward: a.old_ward },
        to: { province: b.old_province, district: b.old_district, ward: b.old_ward } }])[0]!;
      expect(withoutId(q)).toEqual(withoutId(base));
    }
  });
});
