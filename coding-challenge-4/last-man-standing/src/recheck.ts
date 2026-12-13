// Recheck before reject (creative bonus). Only an order the engine is about to reject for its address goes to the
// address module (address-llm/: rules, then a local LLM). Valid orders and other rejections pass untouched.
import type { Address, Engine, Order, Reason } from "./types.js";

export const ADDRESS_REASONS: ReadonlySet<Reason> = new Set<Reason>(["UNKNOWN_PROVINCE", "MISSING_DISTRICT", "UNKNOWN_WARD", "UNKNOWN_NEW_ADDRESS"]);

/** The part of address-llm the engine uses (structural, so the engine does not depend on that folder). */
export interface AddressFixer {
  resolve(text: string): Promise<{ status: string; province: string; district: string | null; ward: string | null }>;
}

const isAddressReason = (r: Reason | null): boolean => r !== null && ADDRESS_REASONS.has(r);

/** One line of text from whatever the order holds: a string, or the fields of an address joined small to large. */
function asText(a: unknown): string | null {
  if (typeof a === "string") return a.trim() || null;
  if (typeof a !== "object" || a === null) return null;
  const { ward, district, province } = a as Partial<Address>;
  const text = [ward, district, province].filter((x): x is string => typeof x === "string" && x.trim() !== "").join(", ");
  return text || null;
}

async function fix(fixer: AddressFixer, a: unknown): Promise<Address | null> {
  const text = asText(a);
  if (!text) return null;
  const r = await fixer.resolve(text);
  if (r.status === "rejected") return null;
  return r.district ? { province: r.province, district: r.district, ward: r.ward } : { province: r.province, ward: r.ward };
}

export async function recheckOrder(engine: Engine, fixer: AddressFixer, order: Order): Promise<Order> {
  if (!isAddressReason(engine.check(order))) return order;
  const [from, to] = [await fix(fixer, order.from), await fix(fixer, order.to)];
  // Change as little as possible: one side, then the other, then both.
  const tries: Order[] = [];
  if (from) tries.push({ ...order, from });
  if (to) tries.push({ ...order, to });
  if (from && to) tries.push({ ...order, from, to });
  return tries.find((t) => !isAddressReason(engine.check(t))) ?? order;
}

interface AddressModule {
  loadBook(dir: string): unknown;
  connectOllama(): Promise<{ client: unknown; reason: string }>;
  createResolver(book: unknown, opts: { llm: unknown; cacheFile?: string }): AddressFixer;
}

/** Loads address-llm/dist at run time (only when recheck is on). Null, with a note on stderr, if it is not built. */
export async function loadAddressFixer(dataDir: string): Promise<AddressFixer | null> {
  let mod: AddressModule;
  try {
    mod = (await import(new URL("../address-llm/dist/index.js", import.meta.url).href)) as AddressModule;
  } catch {
    process.stderr.write("recheck: address-llm/dist not built (make build-address); orders are not rechecked\n");
    return null;
  }
  const off = process.env.CC4_LLM === "off";
  const { client, reason } = off ? { client: null, reason: "LLM off (CC4_LLM=off)" } : await mod.connectOllama();
  process.stderr.write(`recheck: ${client ? reason : `${reason}; rules only`}\n`);
  // LLM answers persist in SQLite across runs (CC4_ADDRESS_CACHE, default .address-cache.db).
  return mod.createResolver(mod.loadBook(dataDir), { llm: client, cacheFile: process.env.CC4_ADDRESS_CACHE ?? ".address-cache.db" });
}
