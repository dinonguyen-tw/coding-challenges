/**
 * Creative bonus: messy address -> structured input. Inputs are built from DATA_DIR (mapping rows), so the tests also
 * run on the judges' data. The LLM is a fake here; `make eval-address` measures the real models.
 */
import { describe, expect, it } from "vitest";
import { loadBook } from "../../address-llm/src/book.js";
import { fold } from "../../address-llm/src/fold.js";
import { connectOllama, type LlmClient } from "../../address-llm/src/llm.js";
import { createResolver } from "../../address-llm/src/resolver.js";
import { DATA_DIR, readMapping } from "../helpers.js";

const data = loadBook(DATA_DIR);
const row = readMapping()[0]!;
const provinces = [...new Set(data.provinces)];
const otherProvince = provinces.find((p) => fold(p) !== fold(row.old_province) && fold(p) !== fold(row.new_province))!;

/** A fake model that answers a fixed JSON and counts its calls. */
function fakeLlm(answer: object): LlmClient & { calls: number } {
  return { model: "fake", calls: 0, async complete() { this.calls++; return JSON.stringify(answer); } };
}

describe("address rules (no LLM)", () => {
  const resolver = createResolver(data);

  it("reads an old-format address without diacritics, any case, extra spaces", async () => {
    const r = await resolver.resolve(`  so 5 ${fold(row.old_ward).toUpperCase()},  ${fold(row.old_district)}, ${fold(row.old_province)} `);
    expect(r).toMatchObject({ status: "resolved", method: "rules", province: row.old_province, district: row.old_district, ward: row.old_ward });
  });

  it("reads a new-format address (ward prefix, no district)", async () => {
    const r = await resolver.resolve(`phường ${row.new_ward}, ${row.new_province}`);
    expect(r).toMatchObject({ status: "resolved", province: row.new_province, district: null, ward: row.new_ward });
  });

  it("rejects text without a province as UNKNOWN_PROVINCE, keeping the text so the engine rejects it too", async () => {
    const r = await resolver.resolve("asdfghjkl");
    expect(r).toMatchObject({ status: "rejected", reason: "UNKNOWN_PROVINCE", province: "asdfghjkl" });
  });
});

describe("address LLM fallback", () => {
  const unreadable = "zzqx somewhere 42";

  it("takes a grounded LLM answer and caches it", async () => {
    const llm = fakeLlm({ province: otherProvince, district: null, ward: null, confidence: 0.9 });
    const resolver = createResolver(data, { llm });
    const r = await resolver.resolve(unreadable);
    expect(r).toMatchObject({ status: "resolved", method: "llm", province: otherProvince });
    const again = await resolver.resolve(`  ${unreadable.toUpperCase()} `);
    expect(again.method).toBe("cache");
    expect(llm.calls).toBe(1);
  });

  it("drops a district or ward that is neither in the data nor in the text", async () => {
    const llm = fakeLlm({ province: otherProvince, district: "Invented District", ward: "Made Up", confidence: 0.9 });
    const r = await createResolver(data, { llm }).resolve(unreadable);
    expect(r).toMatchObject({ province: otherProvince, district: null, ward: null });
  });

  it("rejects UNKNOWN, low confidence and broken JSON", async () => {
    for (const answer of [{ province: "UNKNOWN", district: null, ward: null, confidence: 0 }, { province: otherProvince, district: null, ward: null, confidence: 0.3 }]) {
      expect((await createResolver(data, { llm: fakeLlm(answer) }).resolve(unreadable)).reason).toBe("UNKNOWN_PROVINCE");
    }
    const broken: LlmClient = { model: "broken", complete: async () => "not json" };
    expect((await createResolver(data, { llm: broken }).resolve(unreadable)).reason).toBe("UNKNOWN_PROVINCE");
  });

  it("never asks the LLM when the rules already read the address", async () => {
    const llm = fakeLlm({ province: otherProvince, district: null, ward: null, confidence: 1 });
    const r = await createResolver(data, { llm }).resolve(`${row.old_ward}, ${row.old_district}, ${row.old_province}`);
    expect(r.province).toBe(row.old_province);
    expect(llm.calls).toBe(0);
  });

  it("keeps the rules' province when the LLM names another one", async () => {
    const llm = fakeLlm({ province: otherProvince, district: null, ward: null, confidence: 1 });
    const r = await createResolver(data, { llm }).resolve(`${row.old_province} zzqx unclear words`);
    expect(r).toMatchObject({ province: row.old_province, status: "partial", method: "rules" });
  });

  it("pure mode (eval ablation) gives the model no rules, no province list and no candidates", async () => {
    const seen: { user: string; schema: string }[] = [];
    const llm: LlmClient = { model: "spy", async complete(_s, user, schema) { seen.push({ user, schema: JSON.stringify(schema) }); return JSON.stringify({ province: fold(otherProvince), district: null, ward: null, confidence: 0.9 }); } };
    const r = await createResolver(data, { llm, mode: "pure" }).resolve(`${row.old_ward}, ${row.old_district}, ${row.old_province}`);
    expect(seen).toHaveLength(1); // the rules did not answer first
    expect(seen[0]!.user).not.toContain("Known places");
    expect(seen[0]!.schema).not.toContain("enum");
    expect(r.province).toBe(otherProvince); // matched to the data name, diacritics ignored
  });

  it("turns itself off when Ollama is not running", async () => {
    const { client, reason } = await connectOllama({ host: "http://127.0.0.1:9", probeMs: 300 });
    expect(client).toBeNull();
    expect(reason).toMatch(/not reachable/);
  });
});
