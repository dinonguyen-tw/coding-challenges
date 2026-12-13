// Step 1: coordinates of the 63 old provincial capitals from OpenStreetMap (Nominatim, 1 request per second).
// Usage: node tools/roads/geocode.mjs   -> writes tools/roads/coordinates.json
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const capitals = JSON.parse(readFileSync(new URL("capitals.json", import.meta.url), "utf8"));
const file = new URL("coordinates.json", import.meta.url);
// Kept after every province, so a rerun only asks for what is still missing.
const out = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const search = async (q) => {
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.search = new URLSearchParams({ q, format: "jsonv2", limit: "10", countrycodes: "vn", "accept-language": "vi" });
  for (let attempt = 1; ; attempt++) {
    await sleep(1_100);
    try {
      const res = await fetch(url, { headers: { "User-Agent": "roads-builder/1.0" }, signal: AbortSignal.timeout(10_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (e) {
      console.log(`  ${q}: ${e.message} (attempt ${attempt})`);
      if (attempt === 3) throw e;
      await sleep(5_000);
    }
  }
};

// The town itself, not the (merged) province that may carry the same name. Former cities are "historic" in OSM.
const isTown = (f) => (f.category === "place" && ["city", "town"].includes(f.type))
  || (f.category === "boundary" && !["state", "province"].includes(f.addresstype));

for (const [province, capital] of Object.entries(capitals)) {
  if (out[province]) continue;
  const queries = /^(Thành phố|phường) /.test(capital) ? [capital] : [`thành phố ${capital}`, `thị xã ${capital}`, capital];
  let hit;
  for (const q of queries) {
    hit = (await search(q)).find(isTown);
    if (hit) break;
  }
  if (!hit) throw new Error(`${capital}: not found`);
  out[province] = { capital, lat: Number(hit.lat), lon: Number(hit.lon), match: `${hit.category}/${hit.type}: ${hit.display_name}` };
  writeFileSync(file, JSON.stringify(out, null, 2) + "\n");
  console.log(`${Object.keys(out).length} ${province}`);
}
console.log(`${Object.keys(out).length} coordinates`);
