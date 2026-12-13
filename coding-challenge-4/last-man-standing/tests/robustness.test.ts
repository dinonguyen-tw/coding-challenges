/**
 * What a judge's run can throw at the service that the worked examples do not: no arguments, and spacing around a
 * prefix dot.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { Order } from "../src/types.js";
import { EXAMPLES, runOrders, withoutId } from "./helpers.js";

const TEAM = resolve(__dirname, "..");
const blocks = JSON.parse(readFileSync(EXAMPLES, "utf8")) as { orders: Order[]; expected: unknown[] }[];
const quotedOrder = blocks.find((b) => b.orders.length === 1 && (b.expected[0] as { status: string }).status === "quoted")!.orders[0]!;

describe("robustness", () => {
  it("[ROB-run-no-args] AC-09: ./run.sh with no arguments in the team folder finds the challenge data", () => {
    expect(existsSync(join(TEAM, "data")), "team folder has no data/ of its own").toBe(false);
    const out = execFileSync("./run.sh", [], { cwd: TEAM, input: JSON.stringify(quotedOrder) + "\n", encoding: "utf8" });
    expect(JSON.parse(out.trim())).toMatchObject({ order_id: quotedOrder.order_id, status: "quoted" });
  });

  it("[ROB-prefix-dot] AC-01: a prefix followed by space-dot-space is still a prefix (\"TP . X\" = \"X\")", () => {
    const spaced = (p: string): string => `TP . ${p}`;
    const o = quotedOrder;
    const q = runOrders([{ ...o, from: { ...o.from, province: spaced(o.from.province) }, to: { ...o.to, province: spaced(o.to.province) } }])[0]!;
    expect(withoutId(q)).toEqual(withoutId(runOrders([o])[0]!));
  });

});
