import { describe, expect, it } from "vitest";
import type { Order, Quote } from "../../src/types.js";
import { addDays, runOrders } from "../helpers.js";
import { dataDir, mapping, merger, oldAddr, type Overrides } from "./support.js";

const row = mapping[0]!;
const day = addDays(merger, -10);
const local = (extra: Partial<Order>): Order => ({ order_id: "u", created_at: day, weight_g: 1_000, from: oldAddr(row), to: oldAddr(row), ...extra });
const quote = (extra: Partial<Order>, o: Overrides = {}): Quote => runOrders([local(extra)], dataDir(o))[0]!;

describe("pricing steps", () => {
  it("[UNIT-volume] AC-02: volume weight rounds up to a gram and the larger weight wins", () => {
    expect(quote({ weight_g: 1, length_cm: 1, width_cm: 1, height_cm: 6 }).chargeable_g).toBe(2);
    expect(quote({ weight_g: 3, length_cm: 1, width_cm: 1, height_cm: 6 }).chargeable_g).toBe(3);
  });

  it("[UNIT-blocks] AC-02: every started extra block is charged", () => {
    const bases = [1_000, 1_001, 1_500, 1_501].map((weight_g) => quote({ weight_g }).base);
    expect(bases).toEqual([10_000, 11_000, 11_000, 12_000]);
  });

  it("[UNIT-surcharge] AC-03: only full 1,000 VND steps above the reference count, up to the cap", () => {
    const sur = [19_000, 20_999, 21_000, 22_999, 99_000].map((petrol) => quote({}, { petrol }).surcharge);
    expect(sur).toEqual([0, 0, 300, 600, 900]);
  });

  it("[UNIT-surcharge-floor] AC-03: the surcharge rounds down to a dong", () => {
    expect(quote({}, { petrol: 21_000, firstBlock: 10_010 }).surcharge).toBe(300);
  });

  it("[UNIT-total] AC-03: the total rounds to 1,000 VND, half up", () => {
    expect(quote({}, { firstBlock: 10_499 }).total).toBe(10_000);
    expect(quote({}, { firstBlock: 10_500 }).total).toBe(11_000);
  });
});
