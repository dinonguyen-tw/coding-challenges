/**
 * Address cache: L1 = in-process LRU with a hard `max` (the hot path), L2 = SQLite on disk (survives restarts).
 * Behaviour is checked through the resolver: a cache hit is an LLM call that did not happen.
 */
import { describe, expect, it } from "vitest";
import { loadBook } from "../../address-llm/src/book.js";
import type { LlmClient } from "../../address-llm/src/llm.js";
import { createResolver, type ResolverOptions } from "../../address-llm/src/resolver.js";
import { DATA_DIR } from "../helpers.js";

const data = loadBook(DATA_DIR);
const province = [...new Set(data.provinces)][0]!;

/** Texts the rules cannot read, so each one goes to the (fake) LLM. */
const text = (n: number): string => `zzqx unreadable place ${"abcdefghij"[n]}`;

function countingLlm(): LlmClient & { calls: string[] } {
  return {
    model: "fake", calls: [],
    async complete(_s, user) { this.calls.push(user); return JSON.stringify({ province, district: null, ward: null, confidence: 0.9 }); },
  };
}

/** Options the resolver may not know yet are passed through a variable (no excess-property check). */
const resolverWith = (opts: ResolverOptions & Record<string, unknown>) => createResolver(data, opts);

describe("L1: in-process LRU", () => {
  it("keeps at most `cacheMax` entries and evicts the least recently used", async () => {
    const llm = countingLlm();
    const r = resolverWith({ llm, cacheMax: 2 });
    await r.resolve(text(0)); // A
    await r.resolve(text(1)); // B
    await r.resolve(text(0)); // A again: hit, now most recent
    await r.resolve(text(2)); // C: evicts B, the least recently used
    expect(llm.calls).toHaveLength(3);
    await r.resolve(text(0)); // A still cached
    expect(llm.calls).toHaveLength(3);
    await r.resolve(text(1)); // B was evicted: asks again
    expect(llm.calls).toHaveLength(4);
  });
});
