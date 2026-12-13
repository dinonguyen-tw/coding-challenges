import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import type { Order, Quote } from "../../src/types.js";
import { addDays, runOrders } from "../helpers.js";
import { dataDir, mapping, merger, oldAddr } from "./support.js";

const a = mapping[0]!;
const b = mapping.find((r) => r.old_province !== a.old_province)!;
const order = (order_id: string): Order => ({ order_id, created_at: addDays(merger, -10), weight_g: 500, from: oldAddr(a), to: oldAddr(b) });

describe("robustness", () => {
  it("[UNIT-truck-hub-name] AC-01: a region name from data is normalised before it is compared", () => {
    const q = runOrders([order("t")], dataDir({ truckKey: (r) => `  ${r.toUpperCase()} ` }))[0]!;
    expect(q.reason).toBeNull();
    expect(q.pickup_date).toBe(addDays(merger, -10));
  });

  it("[UNIT-bad-line] AC-09: a line that is not an order is skipped and the run goes on", () => {
    const input = [JSON.stringify(order("x")), "not json", "null", "[1]", JSON.stringify(order("y"))].join("\n") + "\n";
    const r = spawnSync("./run.sh", [dataDir()], { input, encoding: "utf8" });
    expect(r.status).toBe(0);
    expect(r.stdout.trim().split("\n").map((l) => (JSON.parse(l) as Quote).order_id)).toEqual(["x", "y"]);
    expect(r.stderr).toMatch(/line 2/);
  });
});
