import { describe, expect, it } from "vitest";
import type { Order } from "../../src/types.js";
import { addDays, runOrders } from "../helpers.js";
import { boardDay, dataDir, mapping, merger, newAddr, oldAddr } from "./support.js";

const moved = mapping.find((r) => r.old_province !== r.new_province)!;
const good = oldAddr(moved);
const order = (id: string, extra: Partial<Order>): Order => ({ order_id: id, created_at: merger, weight_g: 1_000, from: good, to: good, ...extra });
const reasonOf = (extra: Partial<Order>): string | null => runOrders([order("u", extra)], dataDir())[0]!.reason;

describe("behaviour kept across refactors", () => {
  it("[UNIT-check-order] AC-04: the first failing check wins, over both addresses", () => {
    const nowhere = { ...good, province: "nowhere" };
    const noDistrict = { province: good.province };
    const broken = { from: nowhere, weight_g: 0, length_cm: 1 };
    expect(reasonOf({ ...broken, created_at: addDays(boardDay, -1) })).toBe("NO_PRICE_BOARD");
    expect(reasonOf(broken)).toBe("UNKNOWN_PROVINCE");
    expect(reasonOf({ created_at: addDays(merger, -1), to: noDistrict, weight_g: 0 })).toBe("MISSING_DISTRICT");
    expect(reasonOf({ weight_g: 0, length_cm: 1 })).toBe("BAD_WEIGHT");
    expect(reasonOf({ length_cm: 1 })).toBe("BAD_DIMENSIONS");
  });

  it("[UNIT-mapping-reject] AC-06: unknown old and new addresses are rejected, from before to", () => {
    const badOld = { ...good, ward: "nowhere" };
    const badNew = { ...newAddr(moved), ward: "nowhere" };
    expect(reasonOf({ from: badOld, to: badNew })).toBe("UNKNOWN_WARD");
    expect(reasonOf({ from: badNew, to: badOld })).toBe("UNKNOWN_NEW_ADDRESS");
  });

  it("[UNIT-full-across-merger] AC-06: full days before the merger are skipped without skipping the new hub", () => {
    const old = (id: string): Order => order(id, { created_at: addDays(merger, -3) });
    const fresh: Order = order("new", { from: newAddr(moved), to: newAddr(moved) });
    const q = runOrders([old("a"), old("b"), old("c"), fresh, old("d")], dataDir({ hubKg: 1 }));
    expect(q.map((x) => x.pickup_date)).toEqual([addDays(merger, -3), addDays(merger, -2), addDays(merger, -1), merger, addDays(merger, 1)]);
  });
});
