// The address pipeline: rules first, then cache, then the LLM; every LLM answer is checked against the data again.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { LRUCache } from "lru-cache";
import type { Data } from "../data.js";
import { normalise } from "../names.js";
import { looksLike, topCandidates } from "./candidates.js";
import { DISTRICT_PREFIXES, WARD_PREFIXES, fold, foldTokens, numberedDistrict, numberedWard, squash } from "./fold.js";
import { buildGazetteer, type Gazetteer, type Place } from "./gazetteer.js";
import type { LlmClient } from "./llm.js";
import { parseRules } from "./rules.js";

export interface Resolution extends Place {
  input: string;
  status: "resolved" | "partial" | "rejected";
  method: "rules" | "llm" | "cache" | "none";
  confidence: number;
  /** UNKNOWN_PROVINCE when nothing could be read: the same reason the engine gives. */
  reason: "UNKNOWN_PROVINCE" | null;
  note?: string;
}

/**
 * full: rules + province enum + candidate places from the data + grounding (the production pipeline).
 * enum / pure: ablations for `make eval-address`, to see what the model infers on its own. No rules, no candidates,
 * no worked example; enum keeps only the province list in the schema, pure not even that.
 */
export type ResolverMode = "full" | "enum" | "pure";

export interface ResolverOptions { llm?: LlmClient | null; minConfidence?: number; cacheFile?: string; candidates?: number; mode?: ResolverMode; cacheMax?: number }

const UNKNOWN = "UNKNOWN";

interface LlmAnswer { province: string; district: string | null; ward: string | null; confidence: number }

function schemaFor(gz: Gazetteer, mode: ResolverMode): object {
  const nullableText = { anyOf: [{ type: "string" }, { type: "null" }] };
  return {
    type: "object",
    properties: {
      province: mode === "pure" ? { type: "string" } : { type: "string", enum: [...gz.provinces, UNKNOWN] },
      district: nullableText,
      ward: nullableText,
      confidence: { type: "number", minimum: 0, maximum: 1 },
    },
    required: ["province", "district", "ward", "confidence"],
  };
}

/** The worked example in the prompt is built from the data folder too (R1: no place names in src/). */
function systemPrompt(gz: Gazetteer, mode: ResolverMode): string {
  const first = mode === "full" ? gz.places.find((p) => p.district && p.ward) : undefined;
  const example = first
    ? `\nExample: "so 5 ${fold(first.ward!)} ${fold(first.district!)} ${fold(first.province)}" -> ` +
      JSON.stringify({ province: first.province, district: first.district, ward: first.ward, confidence: 0.95 })
    : "";
  return [
    "You turn a messy Vietnamese delivery address into JSON {province, district, ward, confidence}.",
    `- province: ${mode === "pure" ? "the province name in Vietnamese with diacritics, from the province list in use before the merger" : "one of the allowed values"}. Use your knowledge of Vietnamese nicknames, English names, abbreviations,`,
    "  missing diacritics, typos and well-known cities or districts to find it. If the text is not an address in",
    "  Vietnam, or the province cannot be told, answer UNKNOWN with confidence 0.",
    "- district (quận/huyện/thị xã/thành phố thuộc tỉnh) and ward (phường/xã/thị trấn): the name only, without the",
    `  unit word${mode === "full" ? ". Prefer the spelling from the candidate list when it is the same place. Otherwise copy it from the" : ", in Vietnamese with diacritics, as written in the"}`,
    "  text. null when the text does not name it. Never invent a name that is not in the text.",
    "- Ignore house numbers, street names, people's names and phone numbers.",
    "- confidence: 0..1, how sure you are of the province.",
  ].join("\n") + example;
}

function userPrompt(candidates: Place[], text: string): string {
  if (candidates.length === 0) return `Address: """${text}"""`;
  const lines = candidates.map((p, i) => `${i + 1}. province=${p.province}; district=${p.district ?? "-"}; ward=${p.ward ?? "-"}`);
  return `Known places that look similar (may not contain the answer):\n${lines.join("\n")}\n\nAddress: """${text}"""`;
}

/** A district/ward name from the LLM, kept only if it is grounded: known in the data, numbered, or written in the text. */
function ground(name: unknown, known: string[], text: string, prefixes: string[][], numberedName: (n: string) => string): string | null {
  if (typeof name !== "string" || !name.trim()) return null;
  let t = foldTokens(name);
  const pre = prefixes.find((p) => p.every((w, k) => t[k] === w) && t.length > p.length);
  if (pre) t = t.slice(pre.length);
  if (t.length === 1 && /^\d{1,2}$/.test(t[0]!)) return foldTokens(text).includes(t[0]!) ? numberedName(t[0]!) : null;
  const key = t.join("");
  if (!key) return null;
  // A known name may fix a typo in the text ("ben tanh" -> Bến Thành), so it only has to look like the text.
  const hit = known.find((k) => squash(k) === key);
  if (hit) return looksLike(text, hit) >= 0.5 ? hit : null;
  if (!squash(text).includes(key)) return null;
  return name.trim().replace(/^(quận|huyện|phường|xã|thị xã|thị trấn|q|p|h|x)\.?\s+/i, "");
}

export interface Resolver {
  resolve(text: string): Promise<Resolution>;
  /** Writes the LLM cache to disk (if a cache file was given). */
  save(): void;
  readonly llmCalls: number;
}

export function createResolver(data: Data, opts: ResolverOptions = {}): Resolver {
  const gz = buildGazetteer(data);
  const llm = opts.llm ?? null;
  const minConfidence = opts.minConfidence ?? 0.6;
  const mode = opts.mode ?? "full";
  const schema = schemaFor(gz, mode);
  const system = systemPrompt(gz, mode);
  // A miss is cached as "none" (LRUCache cannot hold null).
  const cache = new LRUCache<string, LlmAnswer | "none">({ max: opts.cacheMax ?? 100_000 });
  const cacheKey = (text: string): string => `${llm?.model ?? ""}\u0000${mode}\u0000${fold(text)}`;
  if (opts.cacheFile && existsSync(opts.cacheFile)) {
    for (const [k, v] of Object.entries(JSON.parse(readFileSync(opts.cacheFile, "utf8")) as Record<string, LlmAnswer | null>)) cache.set(k, v ?? "none");
  }
  let llmCalls = 0;

  const done = (text: string, place: Place, status: Resolution["status"], method: Resolution["method"], confidence: number, note?: string): Resolution =>
    ({ input: text, ...place, status, method, confidence, reason: null, ...(note ? { note } : {}) });
  const reject = (text: string, method: Resolution["method"], note: string): Resolution =>
    ({ input: text, province: text, district: null, ward: null, status: "rejected", method, confidence: 0, reason: "UNKNOWN_PROVINCE", note });

  async function ask(text: string): Promise<{ answer: LlmAnswer | null; cached: boolean }> {
    const key = cacheKey(text);
    const hit = cache.get(key);
    if (hit !== undefined) return { answer: hit === "none" ? null : hit, cached: true };
    llmCalls++;
    let answer: LlmAnswer | null = null;
    try {
      const raw = JSON.parse(await llm!.complete(system, userPrompt(mode === "full" ? topCandidates(gz, text, opts.candidates ?? 24) : [], text), schema)) as Partial<LlmAnswer>;
      if (typeof raw.province === "string" && typeof raw.confidence === "number") {
        answer = { province: raw.province, district: raw.district ?? null, ward: raw.ward ?? null, confidence: raw.confidence };
      }
    } catch { answer = null; }
    cache.set(key, answer ?? "none");
    return { answer, cached: false };
  }

  /** enum / pure: the model's answer as it is; only the province is matched to the data (diacritics ignored). */
  async function ablation(text: string): Promise<Resolution> {
    if (!llm) return reject(text, "none", "LLM off");
    const { answer, cached } = await ask(text);
    const method = cached ? "cache" : "llm";
    if (!answer) return reject(text, method, "LLM gave no usable JSON");
    const province = gz.provinces.find((p) => squash(p) === squash(answer.province));
    if (!province) return reject(text, method, `LLM: ${answer.province} is not a known province`);
    if (answer.confidence < minConfidence) return reject(text, method, `LLM confidence ${answer.confidence} < ${minConfidence}`);
    const text_ = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
    return done(text, { province, district: text_(answer.district), ward: text_(answer.ward) }, "resolved", method, answer.confidence);
  }

  return {
    get llmCalls() { return llmCalls; },
    save() {
      if (opts.cacheFile && cache.size > 0) writeFileSync(opts.cacheFile, JSON.stringify(Object.fromEntries(cache.entries()), null, 0));
    },
    async resolve(text: string): Promise<Resolution> {
      if (mode !== "full") return ablation(text);
      const rules = parseRules(gz, text);
      if (rules.kind === "exact") return done(text, rules.place, "resolved", "rules", 1);
      if (!llm) {
        return rules.kind === "partial"
          ? done(text, rules.place, "partial", "rules", 1, "LLM off: district/ward unclear")
          : reject(text, "none", "no province found and LLM off");
      }
      const { answer, cached } = await ask(text);
      const method = cached ? "cache" : "llm";
      const fallback = (why: string): Resolution =>
        rules.kind === "partial" ? done(text, rules.place, "partial", "rules", 1, why) : reject(text, method, why);
      if (!answer) return fallback("LLM gave no usable JSON");
      if (answer.province === UNKNOWN || !gz.provinces.includes(answer.province)) return fallback("LLM: not a known province");
      if (answer.confidence < minConfidence) return fallback(`LLM confidence ${answer.confidence} < ${minConfidence}`);
      if (rules.kind === "partial" && normalise(rules.place.province) !== normalise(answer.province)) return fallback("LLM province differs from the rules");
      const p = answer.province;
      const knownDistricts = gz.districts.get(p) ?? [];
      const knownWards = [...(gz.oldRows.get(p) ?? []).map((r) => r.ward), ...(gz.newWards.get(p) ?? [])];
      const place: Place = {
        province: p,
        district: ground(answer.district, knownDistricts, text, DISTRICT_PREFIXES, numberedDistrict) ?? (rules.kind === "partial" ? rules.place.district : null),
        ward: ground(answer.ward, knownWards, text, WARD_PREFIXES, numberedWard) ?? (rules.kind === "partial" ? rules.place.ward : null),
      };
      return done(text, place, "resolved", method, answer.confidence);
    },
  };
}
