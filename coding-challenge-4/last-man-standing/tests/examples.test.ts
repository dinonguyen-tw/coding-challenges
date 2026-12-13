import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Order, Quote } from "../src/types.js";
import { EXAMPLES, runOrders } from "./helpers.js";

// Brief 2.6: each block starts from empty hubs. IDs: [EX-<block name>] (see spec/ac.yaml).
const blocks = JSON.parse(readFileSync(EXAMPLES, "utf8")) as { name: string; orders: Order[]; expected: Quote[] }[];
const slug = (s: string): string => s.toLowerCase().replace(/\s+/g, "-");

describe("worked examples", () => {
  for (const b of blocks) {
    it(`[EX-${slug(b.name)}] worked example ${b.name}`, () => {
      expect(runOrders(b.orders)).toEqual(b.expected);
    });
  }
});
