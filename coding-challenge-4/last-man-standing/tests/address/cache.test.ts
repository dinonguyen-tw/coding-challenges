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
import { createResolver, type Resolver, type ResolverOptions } from "../../address-llm/src/resolver.js";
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

const resolverWith = (opts: ResolverOptions): Resolver => createResolver(data, opts);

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
  const stats = (r: Resolver) => r.stats();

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

describe("what is cached", () => {
  it("does not cache a failed call (Ollama down, timeout): the next request asks again", async () => {
    let calls = 0;
    const flaky: LlmClient = {
      model: "flaky",
      async complete() {
        calls++;
        if (calls === 1) throw new Error("timeout");
        return JSON.stringify({ province, district: null, ward: null, confidence: 0.9 });
      },
    };
    const r = createResolver(data, { llm: flaky });
    expect((await r.resolve(text(0))).status).toBe("rejected");
    expect(await r.resolve(text(0))).toMatchObject({ status: "resolved", method: "llm", province });
    expect(calls).toBe(2);
  });

  it("does cache an answer the model gave but we could not use, so the same junk costs one call", async () => {
    let calls = 0;
    const junk: LlmClient = { model: "junk", async complete() { calls++; return "not json"; } };
    const r = createResolver(data, { llm: junk });
    await r.resolve(text(0));
    await r.resolve(text(0));
    expect(calls).toBe(1);
  });

  it("hot path: a repeated address (any case or spacing) is answered from L1 without parsing it again", async () => {
    const r = createResolver(data);
    const first = await r.resolve(`phường x, ${province}`);
    const again = await r.resolve(`  PHƯỜNG   X,  ${province.toUpperCase()} `);
    expect(r.stats()).toMatchObject({ resolvedHits: 1 });
    expect(again).toEqual({ ...first, input: `  PHƯỜNG   X,  ${province.toUpperCase()} ` });
  });
});
