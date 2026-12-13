/**
 * Engine integration: an order is rechecked only when the engine is about to reject it for its address
 * (UNKNOWN_PROVINCE, MISSING_DISTRICT, UNKNOWN_WARD, UNKNOWN_NEW_ADDRESS). Then the address module reads the messy
 * address and the order is quoted with the fixed one. Everything else goes through untouched.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createEngine } from "../../src/engine.js";
import type { Address, Order, Quote } from "../../src/types.js";
import { loadBook } from "../../address-llm/src/book.js";
import { fold } from "../../address-llm/src/fold.js";
import { createResolver } from "../../address-llm/src/resolver.js";
import { DATA_DIR, EXAMPLES } from "../helpers.js";

interface Fixer { resolve(text: string): Promise<{ status: string; province: string; district: string | null; ward: string | null }> }
interface RecheckModule { recheckOrder(engine: ReturnType<typeof createEngine>, fixer: Fixer, order: Order): Promise<Order> }
const RECHECK: string = "../../src/recheck.js"; // not built yet in the red commit
const load = async (): Promise<RecheckModule> => (await import(RECHECK)) as RecheckModule;
const check = (engine: ReturnType<typeof createEngine>, o: Order): string | null =>
  (engine as unknown as { check(o: Order): string | null }).check(o);

const blocks = JSON.parse(readFileSync(EXAMPLES, "utf8")) as { name: string; orders: Order[]; expected: Quote[] }[];
const quoted = blocks.filter((b) => b.orders.length === 1 && b.expected[0]!.status === "quoted");
const resolver = createResolver(loadBook(DATA_DIR)); // rules only, no LLM
const spy = (): Fixer & { calls: number } => ({ calls: 0, async resolve(t) { this.calls++; return resolver.resolve(t); } });

/** The same place as people type it: no diacritics, upper case, a "TP." in front of the province. */
const messy = (a: Address): Address => ({
  province: `TP. ${fold(a.province).toUpperCase()}`,
  ...(a.district ? { district: fold(a.district) } : {}),
  ...(a.ward ? { ward: fold(a.ward) } : {}),
});

describe("engine.check", () => {
  it("gives the reason quote() would give, without touching run state", () => {
    const engine = createEngine(DATA_DIR);
    const o = quoted[0]!.orders[0]!;
    expect(check(engine, o)).toBeNull();
    expect(check(engine, { ...o, from: messy(o.from) })).toBe("UNKNOWN_PROVINCE");
    expect(check(engine, { ...o, weight_g: -1 })).toBe("BAD_WEIGHT");
    expect(engine.quote(o).duplicate).toBe(false); // check() did not mark the id as seen
  });
});

describe("recheck before reject", () => {
  it("leaves a valid order alone and never calls the address module", async () => {
    const { recheckOrder } = await load();
    const fixer = spy();
    const o = quoted[0]!.orders[0]!;
    expect(await recheckOrder(createEngine(DATA_DIR), fixer, o)).toEqual(o);
    expect(fixer.calls).toBe(0);
  });

  it("does not recheck an order rejected for something other than its address", async () => {
    const { recheckOrder } = await load();
    const fixer = spy();
    const o = { ...quoted[0]!.orders[0]!, weight_g: 0 };
    await recheckOrder(createEngine(DATA_DIR), fixer, o);
    expect(fixer.calls).toBe(0);
  });

  it.each(quoted.map((b) => [b.name, b] as const))("%s written messy gets the same quote as the clean order", async (_n, b) => {
    const { recheckOrder } = await load();
    const o = b.orders[0]!;
    const dirty: Order = { ...o, from: messy(o.from), to: messy(o.to) };
    expect(createEngine(DATA_DIR).quote(dirty).status).toBe("rejected");
    const engine = createEngine(DATA_DIR);
    expect(engine.quote(await recheckOrder(engine, spy(), dirty))).toEqual(b.expected[0]);
  });

  it("keeps an unreadable address, so the engine still rejects it with UNKNOWN_PROVINCE", async () => {
    const { recheckOrder } = await load();
    const o = { ...quoted[0]!.orders[0]!, to: { province: "asdfghjkl", district: "x", ward: "y" } };
    const engine = createEngine(DATA_DIR);
    expect(engine.quote(await recheckOrder(engine, spy(), o)).reason).toBe("UNKNOWN_PROVINCE");
  });
});
