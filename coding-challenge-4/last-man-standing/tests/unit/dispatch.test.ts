import { describe, expect, it } from "vitest";
import type { Order } from "../../src/types.js";
import { addDays, runOrders } from "../helpers.js";
import { boardDay, dataDir, mapping, merger, newAddr, oldAddr } from "./support.js";

const moved = mapping.find((r) => r.old_province !== r.new_province)!;
const other = mapping.find((r) => r.old_province !== moved.old_province)!;

describe("dispatch and distance edges", () => {
  it("[UNIT-too-heavy] AC-05: the daily capacity itself fits, one gram more is TOO_HEAVY", () => {
    const mk = (id: string, weight_g: number): Order => ({ order_id: id, created_at: boardDay, weight_g, from: oldAddr(moved), to: oldAddr(moved) });
    const dir = dataDir({ hubKg: 5 });
    expect(runOrders([mk("a", 5_000)], dir)[0]!.status).toBe("quoted");
    expect(runOrders([mk("b", 5_001)], dir)[0]!.reason).toBe("TOO_HEAVY");
  });

  it("[UNIT-slip] AC-06: an old order slipping past the merger takes room in the new province's hub", () => {
    const eve = addDays(merger, -1);
    const old = (id: string): Order => ({ order_id: id, created_at: eve, weight_g: 1_000, from: oldAddr(moved), to: oldAddr(moved) });
    const onMergerDay: Order = { order_id: "new", created_at: merger, weight_g: 1_000, from: newAddr(moved), to: newAddr(moved) };
    const q = runOrders([old("first"), onMergerDay, old("slips")], dataDir({ hubKg: 1 }));
    expect(q.map((x) => x.pickup_date)).toEqual([eve, merger, addDays(merger, 1)]);
  });

  it("[UNIT-no-route] AC-10: unjoined depots are NO_ROUTE, the same depot is 0 km", () => {
    const dir = dataDir({ roads: { effective_from: boardDay, motorbike_max_km: 35, extra_day_km: 500, roads: [] } });
    const mk = (id: string, to: typeof moved): Order => ({ order_id: id, created_at: addDays(merger, -1), weight_g: 500, from: oldAddr(moved), to: oldAddr(to) });
    expect(runOrders([mk("a", other)], dir)[0]!.reason).toBe("NO_ROUTE");
    expect(runOrders([mk("b", moved)], dir)[0]!.distance_km).toBe(0);
  });
});
