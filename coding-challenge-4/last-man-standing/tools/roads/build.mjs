// Step 2: driving distances between the 63 capitals (OSRM, OpenStreetMap data), reduced to roads inside Vietnam.
// Usage: node tools/roads/build.mjs   -> writes tools/roads/roads.json (about one request per road)
import { readFileSync, writeFileSync } from "node:fs";

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const provinces = Object.keys(read("capitals.json"));
const coords = read("coordinates.json");

const points = provinces.map((p) => `${coords[p].lon},${coords[p].lat}`).join(";");
const res = await fetch(`https://router.project-osrm.org/table/v1/driving/${points}?annotations=distance`, {
  headers: { "User-Agent": "roads-builder/1.0" }, signal: AbortSignal.timeout(60_000),
});
if (!res.ok) throw new Error(`OSRM: HTTP ${res.status}`);
const metres = (await res.json()).distances;
const n = provinces.length;
const km = provinces.map((_, i) => provinces.map((_, j) => {
  if (metres[i][j] === null || metres[j][i] === null) throw new Error(`no route: ${provinces[i]} - ${provinces[j]}`);
  return i === j ? 0 : Math.max(1, Math.round((metres[i][j] + metres[j][i]) / 2000));
}));

// OSRM may cross into Laos or Cambodia, so a road is kept only when its whole route stays in Vietnam.
const agent = { headers: { "User-Agent": "roads-builder/1.0" } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function getJson(url) {
  for (let attempt = 1; ; attempt++) {
    await sleep(1_100);
    try {
      const r = await fetch(url, { ...agent, signal: AbortSignal.timeout(30_000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.json();
    } catch (e) {
      console.log(`  ${e.message} (attempt ${attempt})`);
      if (attempt === 4) throw e;
      await sleep(5_000 * attempt);
    }
  }
}

const found = await getJson("https://nominatim.openstreetmap.org/search?country=Vietnam&format=jsonv2&limit=1&polygon_geojson=1&polygon_threshold=0.002");
const border = found[0].geojson;
const rings = border.type === "MultiPolygon" ? border.coordinates.map((c) => c[0]) : [border.coordinates[0]];
const boxed = rings.map((ring) => ({
  ring,
  minX: Math.min(...ring.map((c) => c[0])), maxX: Math.max(...ring.map((c) => c[0])),
  minY: Math.min(...ring.map((c) => c[1])), maxY: Math.max(...ring.map((c) => c[1])),
}));
const inVietnam = ([x, y]) => boxed.some(({ ring, minX, maxX, minY, maxY }) => {
  if (x < minX || x > maxX || y < minY || y > maxY) return false;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[i], [bx, by] = ring[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  }
  return inside;
});

/** Kilometres of the route that lie outside Vietnam. */
async function kmAbroad(i, j) {
  const pair = `${coords[provinces[i]].lon},${coords[provinces[i]].lat};${coords[provinces[j]].lon},${coords[provinces[j]].lat}`;
  const line = (await getJson(`https://router.project-osrm.org/route/v1/driving/${pair}?overview=full&geometries=geojson`)).routes[0].geometry.coordinates;
  let out = 0;
  for (let k = 1; k < line.length; k++) {
    const [ax, ay] = line[k - 1], [bx, by] = line[k];
    if (!inVietnam(line[k])) out += Math.hypot((bx - ax) * 108, (by - ay) * 111);
  }
  return out;
}

// Shortest pairs first: a pair becomes a road unless the roads so far already get there at most DETOUR longer.
const DETOUR = 0.03;
const LONGEST_ROAD_KM = 450; // longer trips are made of several roads
const ABROAD_KM = 3; // a road may brush the border line
const short = km.map((_, i) => km.map((__, j) => (i === j ? 0 : Infinity)));
const roads = [], abroad = [];
const pairs = [];
for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (km[i][j] <= LONGEST_ROAD_KM) pairs.push([i, j]);
pairs.sort(([a, b], [c, d]) => km[a][b] - km[c][d] || a - c || b - d);
for (const [i, j] of pairs) {
  const d = km[i][j];
  if (short[i][j] <= d * (1 + DETOUR)) continue;
  const out = await kmAbroad(i, j);
  if (out > ABROAD_KM) { abroad.push(`${provinces[i]} - ${provinces[j]} (${Math.round(out)} km outside)`); continue; }
  roads.push({ from: provinces[i], to: provinces[j], km: d });
  console.log(`road ${roads.length}: ${provinces[i]} - ${provinces[j]} ${d} km`);
  const before = short.map((row) => [row[i], row[j]]);
  for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
    short[a][b] = Math.min(short[a][b], before[a][0] + d + before[b][1], before[a][1] + d + before[b][0]);
  }
}
console.log(`${roads.length} roads; ${abroad.length} candidates rejected for leaving Vietnam`);
console.log(abroad.join("\n"));

// The rule settings are not geography: keep the challenge's example values.
const { effective_from, motorbike_max_km, extra_day_km } = read("../../../data/roads.json");
const lines = roads.map((r) => `    ${JSON.stringify(r)}`).join(",\n");
writeFileSync(new URL("roads.json", import.meta.url),
  `{\n  "effective_from": "${effective_from}",\n  "motorbike_max_km": ${motorbike_max_km},\n  "extra_day_km": ${extra_day_km},\n  "roads": [\n${lines}\n  ]\n}\n`);
