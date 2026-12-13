// Step 1 of the address pipeline: a deterministic parser. Cheap, exact, and it runs before any LLM call.
import { DISTRICT_PREFIXES, PROVINCE_PREFIXES, WARD_PREFIXES, bare, fold, foldTokens, numberedDistrict, numberedWard } from "./fold.js";
import type { Gazetteer, Place } from "./gazetteer.js";

export type RulesVerdict =
  /** province plus a mapping row, or district and ward both clearly marked: no LLM needed */
  | { kind: "exact"; place: Place }
  /** province found, the rest unclear: an LLM may fill district/ward */
  | { kind: "partial"; place: Place }
  | { kind: "none" };

/** Words that say nothing about the place. */
const NOISE = new Set(["vietnam", "vn", "province"]);

type Role = "ward" | "district" | "province" | "any";

const startsAt = (tokens: string[], at: number, phrase: string[]): boolean =>
  phrase.every((w, k) => tokens[at + k] === w);

/** The prefix that ends right before index `at`, if any. */
function roleBefore(tokens: string[], at: number): Role {
  const ends = (list: string[][]): boolean => list.some((p) => at - p.length >= 0 && startsAt(tokens, at - p.length, p));
  if (ends(WARD_PREFIXES)) return "ward";
  if (ends(DISTRICT_PREFIXES)) return "district";
  if (ends(PROVINCE_PREFIXES)) return "province";
  return "any";
}

interface Hit { name: string; start: number; end: number; role: Role }

function findName(tokens: string[], name: string, used: boolean[]): Hit[] {
  const phrase = foldTokens(name);
  const hits: Hit[] = [];
  if (phrase.length === 0) return hits;
  for (let i = 0; i + phrase.length <= tokens.length; i++) {
    if (startsAt(tokens, i, phrase) && !used.slice(i, i + phrase.length).some(Boolean)) {
      hits.push({ name, start: i, end: i + phrase.length, role: roleBefore(tokens, i) });
    }
  }
  return hits;
}

/** "quan 5" / "q 5" -> Quận 5, "phuong 12" / "p 12" / "f 12" -> Phường 12. */
function numbered(tokens: string[], prefixes: string[][], used: boolean[]): { n: string; start: number; end: number } | null {
  for (let i = 0; i < tokens.length; i++) {
    if (!/^\d{1,2}$/.test(tokens[i]!) || used[i]) continue;
    if (prefixes.some((p) => i - p.length >= 0 && startsAt(tokens, i - p.length, p))) return { n: tokens[i]!, start: i, end: i + 1 };
  }
  return null;
}

const mark = (used: boolean[], h: { start: number; end: number }): void => { for (let i = h.start; i < h.end; i++) used[i] = true; };

/** Text after a ward or district prefix in a comma-separated segment, diacritics kept: "P. Tân Định" -> "Tân Định". */
/** Only for text in parts: without commas the end of the name is unknown, which is a job for the LLM. */
function segmentAfterPrefix(text: string, prefixes: string[][]): string | null {
  const segs = text.split(/[,;\n]+/);
  if (segs.length < 2) return null;
  for (const seg of segs) {
    const t = foldTokens(seg);
    const p = prefixes.find((pre) => startsAt(t, 0, pre) && t.length > pre.length);
    if (!p) continue;
    // Drop as many leading words (and dots) as the prefix has, from the original text.
    const words = seg.trim().replace(/^(\S+?)\.(?=\S)/, "$1. ").split(/\s+/);
    const rest = words.slice(p.length).join(" ").replace(/^\.+\s*/, "").trim();
    if (rest && !/^\d+$/.test(rest)) return rest;
  }
  return null;
}

export function parseRules(gz: Gazetteer, text: string): RulesVerdict {
  // Commas end a part: a "," token stops a prefix in one part from reaching a name in the next.
  const tokens = text.split(/[,;\n]+/).map(foldTokens).filter((t) => t.length > 0).flatMap((t, i) => (i ? [",", ...t] : t));
  const used = tokens.map(() => false);

  // Province: rightmost alias that is not marked as a ward or district ("phường Bình Phước" is a ward).
  // Second pass without that limit, for names that end in a prefix word ("huyen dan phuong ha noi").
  let best = null as { province: string; start: number; end: number } | null;
  for (const strict of [true, false]) {
    for (const a of gz.provinceAliases) {
      for (let i = 0; i + a.tokens.length <= tokens.length; i++) {
        if (!startsAt(tokens, i, a.tokens)) continue;
        const role = roleBefore(tokens, i);
        if (strict && (role === "ward" || role === "district")) continue;
        const end = i + a.tokens.length;
        if (!best || end > best.end || (end === best.end && i < best.start)) best = { province: a.province, start: i, end };
      }
    }
    if (best) break;
  }
  if (!best) return { kind: "none" };
  const province = best.province;
  mark(used, best);
  // Prefix words in front of the province are used too.
  for (const p of PROVINCE_PREFIXES) if (best.start - p.length >= 0 && startsAt(tokens, best.start - p.length, p)) mark(used, { start: best.start - p.length, end: best.start });

  const districtHits = (gz.districts.get(province) ?? []).flatMap((d) => findName(tokens, d, used)).filter((h) => h.role !== "ward");
  const numDistrict = numbered(tokens, DISTRICT_PREFIXES, used);
  const districtNames = new Set(districtHits.map((h) => h.name));
  if (numDistrict) {
    const known = (gz.districts.get(province) ?? []).find((d) => bare(d) === String(Number(numDistrict.n)));
    districtNames.add(known ?? numberedDistrict(numDistrict.n));
  }

  // Old format: one mapping row whose district and ward are both in the text.
  const rows = (gz.oldRows.get(province) ?? []).filter((r) => {
    if (![...districtNames].some((d) => bare(d) === bare(r.district))) return false;
    return findName(tokens, r.ward, used).some((h) => h.role === "ward" || h.role === "any");
  });
  if (rows.length === 1) return { kind: "exact", place: { province, district: rows[0]!.district, ward: rows[0]!.ward } };

  // New format: exactly one new ward of this province, and no district in the text, unless that "district" is the
  // same name without a unit word (a name that is both an old district and a new ward, e.g. after the merger).
  const newWardNames = new Set((gz.newWards.get(province) ?? []).map(bare));
  const onlyWardLike = !numDistrict && districtHits.every((h) => h.role === "any" && newWardNames.has(bare(h.name)));
  if (districtNames.size === 0 || onlyWardLike) {
    const wards = (gz.newWards.get(province) ?? []).filter((w) => findName(tokens, w, used).some((h) => h.role === "ward" || h.role === "any"));
    if (wards.length === 1) return { kind: "exact", place: { province, district: null, ward: wards[0]! } };
  }

  // Not a known row: take what the prefixes say clearly.
  const district = districtNames.size === 1 ? [...districtNames][0]! : segmentAfterPrefix(text, DISTRICT_PREFIXES);
  const numWard = numbered(tokens, WARD_PREFIXES, used);
  const ward = numWard ? numberedWard(numWard.n) : segmentAfterPrefix(text, WARD_PREFIXES);
  const place: Place = { province, district, ward };
  if (district && ward) return { kind: "exact", place };

  // Nothing left in the text but the province (and house numbers): the province alone is the full answer.
  for (const h of districtHits) mark(used, h);
  if (numDistrict) mark(used, numDistrict);
  if (numWard) mark(used, numWard);
  const prefixWords = new Set([...WARD_PREFIXES, ...DISTRICT_PREFIXES, ...PROVINCE_PREFIXES].flat());
  const rest = tokens.filter((t, i) => !used[i] && t !== "," && !prefixWords.has(t) && !NOISE.has(t) && !/^\d+[a-z]?$/.test(t) && fold(t).length > 0);
  if (rest.length === 0) return { kind: "exact", place };
  return { kind: "partial", place };
}
