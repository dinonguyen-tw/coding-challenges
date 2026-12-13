// AC-01: the one function that normalises every name (data and input) before comparing.
// NFC -> trim and collapse spaces -> ignore case -> drop one leading prefix (only when a dot, a space or both follow).

// Longest first, so "thành phố" wins over shorter prefixes that share its start.
const PREFIXES = ["thành phố", "thị trấn", "thị xã", "phường", "huyện", "quận", "tỉnh", "xã", "tp", "tx", "tt", "q", "h", "p", "x"];
// "TP . X" (space, dot, space) counts as "a dot and a space".
const PREFIX_RE = new RegExp(`^(?:${PREFIXES.join("|")})(?: ?\\. ?| )`);

const cache = new Map<string, string>();
const CACHE_LIMIT = 100_000;

export function normalise(name: string): string {
  const hit = cache.get(name);
  if (hit !== undefined) return hit;
  const base = name.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
  const m = PREFIX_RE.exec(base);
  const rest = m ? base.slice(m[0].length) : base;
  const out = rest.length > 0 ? rest : base; // a name is never stripped to empty
  if (cache.size < CACHE_LIMIT) cache.set(name, out);
  return out;
}
