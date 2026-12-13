/**
 * Address cache: L1 = in-process LRU with a hard `max` (the hot path), L2 = SQLite on disk (survives restarts).
 * Behaviour is checked through the resolver: a cache hit is an LLM call that did not happen.
 */
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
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

describe("L2: SQLite on disk", () => {
  const dbFile = (): string => join(mkdtempSync(join(tmpdir(), "addr-cache-")), "cache.db");
  type Stats = { l1Hits: number; l2Reads: number; l2Writes: number };
  const stats = (r: unknown): Stats => (r as { stats(): Stats }).stats();

  it("writes each new LLM answer through to an SQLite file", async () => {
    const file = dbFile();
    const r = resolverWith({ llm: countingLlm(), cacheFile: file });
    await r.resolve(text(0));
    expect(readFileSync(file).subarray(0, 15).toString()).toBe("SQLite format 3");
    expect(stats(r).l2Writes).toBe(1);
  });

  it("serves answers again after a restart, without asking the LLM and without reading SQLite per request", async () => {
    const file = dbFile();
    await resolverWith({ llm: countingLlm(), cacheFile: file }).resolve(text(0)); // no save() call: write-through
    const llm = countingLlm();
    const r = resolverWith({ llm, cacheFile: file });
    const again = await r.resolve(text(0));
    expect(again.method).toBe("cache");
    expect(llm.calls).toHaveLength(0);
    expect(stats(r).l2Reads).toBe(0); // preloaded into L1 at start
  });

  it("reads SQLite only on an L1 miss (evicted entry), before asking the LLM", async () => {
    const llm = countingLlm();
    const r = resolverWith({ llm, cacheFile: dbFile(), cacheMax: 1 });
    await r.resolve(text(0));
    await r.resolve(text(1)); // evicts text(0) from L1; still in SQLite
    await r.resolve(text(0));
    expect(llm.calls).toHaveLength(2);
    expect(stats(r).l2Reads).toBe(1);
  });
});
