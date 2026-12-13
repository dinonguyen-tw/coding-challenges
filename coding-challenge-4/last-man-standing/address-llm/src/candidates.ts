// Candidate places for the LLM prompt: the known places whose names look most like the text (trigram containment).
import { squash } from "./fold.js";
import type { Gazetteer, Place } from "./gazetteer.js";

const trigrams = (s: string): Set<string> => {
  const padded = `  ${s} `;
  const out = new Set<string>();
  for (let i = 0; i + 3 <= padded.length; i++) out.add(padded.slice(i, i + 3));
  return out;
};

/** Share of the name's trigrams found in the text: 1 = the name is in the text, typos lower it a little. */
function containment(text: Set<string>, name: string): number {
  const t = trigrams(squash(name));
  let hit = 0;
  for (const g of t) if (text.has(g)) hit++;
  return t.size ? hit / t.size : 0;
}

export const looksLike = (text: string, name: string): number => containment(trigrams(squash(text)), name);

export function topCandidates(gz: Gazetteer, text: string, limit = 24): Place[] {
  const grams = trigrams(squash(text));
  const scored = gz.places.map((p) => {
    const parts = [p.province, p.district, p.ward].filter((x): x is string => !!x);
    const score = parts.reduce((s, part) => s + containment(grams, part), 0);
    return { p, score };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((s) => s.p);
}
