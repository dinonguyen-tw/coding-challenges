// make eval-address: accuracy of the messy-address pipeline, rules only and with each local model.
// Usage: node scripts/eval-address.mjs <eval.jsonl> <data_dir> [model ...]   (VERBOSE=1 lists every miss)
import { readFileSync } from "node:fs";
import { loadData } from "../dist/data.js";
import { normalise } from "../dist/names.js";
import { fold } from "../dist/address/fold.js";
import { connectOllama } from "../dist/address/llm.js";
import { createResolver } from "../dist/address/resolver.js";
import { buildGazetteer } from "../dist/address/gazetteer.js";
import { topCandidates } from "../dist/address/candidates.js";

const [evalFile, dataDir, ...models] = process.argv.slice(2);
const items = readFileSync(evalFile, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));
const data = loadData(dataDir);
// Leak check: is the expected answer one of the places the full prompt shows the model?
const gz = buildGazetteer(data);
for (const it of items) {
  it.group = !it.expect ? "reject" : topCandidates(gz, it.text).some((p) => ["province", "district", "ward"].every((k) => same(p[k], it.expect[k]))) ? "shown" : "hidden";
}
function same(a, b) { return fold(normalise(a ?? "")) === fold(normalise(b ?? "")); }
const pct = (n, d) => (d ? `${((100 * n) / d).toFixed(1)}%` : "-");
const quantile = (xs, q) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };

async function run(label, llm, mode = "full") {
  const resolver = createResolver(data, { llm, mode });
  if (llm) await llm.complete("Reply with JSON.", "ping", { type: "object" }).catch(() => {}); // load the model before timing
  const g = { shown: [0, 0], hidden: [0, 0] };
  const s = { pos: 0, neg: 0, prov: 0, full: 0, rejected: 0, wrongAccept: 0, negRejected: 0, ms: [], misses: [] };
  for (const it of items) {
    const before = resolver.llmCalls;
    const t0 = performance.now();
    const r = await resolver.resolve(it.text);
    if (resolver.llmCalls > before) s.ms.push(performance.now() - t0);
    const rejected = r.status === "rejected";
    if (rejected) s.rejected++;
    const e = it.expect;
    let ok;
    if (!e) { s.neg++; ok = rejected; if (rejected) s.negRejected++; else s.wrongAccept++; }
    else {
      s.pos++;
      const provOk = !rejected && same(r.province, e.province);
      if (provOk) s.prov++;
      if (!rejected && !provOk) s.wrongAccept++;
      ok = provOk && same(r.district, e.district) && same(r.ward, e.ward);
      if (ok) s.full++;
      g[it.group][1]++;
      if (ok) g[it.group][0]++;
    }
    if (!ok) s.misses.push(`  ${it.id} [${it.tag}] ${JSON.stringify(it.text)} -> ${rejected ? "REJECTED" : [r.province, r.district, r.ward].join(" / ")} (${r.method}${r.note ? `: ${r.note}` : ""}) want ${e ? [e.province, e.district, e.ward].join(" / ") : "REJECT"}`);
  }
  const p50 = quantile(s.ms, 0.5), p95 = quantile(s.ms, 0.95);
  return {
    mode: label, items: items.length,
    "full match": pct(s.full + s.negRejected, items.length),
    "answer shown": pct(...g.shown),
    "answer hidden": pct(...g.hidden),
    "province ok": pct(s.prov, s.pos),
    "reject rate": pct(s.rejected, items.length),
    "wrong accept": `${s.wrongAccept}`,
    "neg rejected": `${s.negRejected}/${s.neg}`,
    "LLM calls": `${s.ms.length}`,
    "LLM p50/p95 ms": p50 === null ? "-" : `${Math.round(p50)}/${Math.round(p95)}`,
    misses: s.misses,
  };
}

const rows = [await run("rules only", null)];
for (const model of models) {
  const { client, reason } = await connectOllama({ model });
  if (!client) { rows.push({ mode: model, items: items.length, "full match": `skipped: ${reason}` }); continue; }
  for (const mode of ["pure", "enum", "full"]) rows.push(await run(`${model} ${mode}`, client, mode));
}

const cols = ["mode", "items", "full match", "answer shown", "answer hidden", "province ok", "reject rate", "wrong accept", "neg rejected", "LLM calls", "LLM p50/p95 ms"];
const width = cols.map((c) => Math.max(c.length, ...rows.map((r) => String(r[c] ?? "").length)));
const line = (vals) => vals.map((v, i) => String(v ?? "").padEnd(width[i])).join(" | ");
console.log(`messy-address eval: ${items.length} items (${items.filter((i) => !i.expect).length} must be rejected), data ${dataDir}\n`);
console.log(line(cols));
console.log(width.map((w) => "-".repeat(w)).join("-|-"));
for (const r of rows) console.log(line(cols.map((c) => r[c])));
const n = (grp) => items.filter((i) => i.group === grp).length;
console.log(`\nanswer shown (${n("shown")} items) = the right place is among the candidates the full prompt lists; answer hidden (${n("hidden")}) = it is not, the model must know it.`);
console.log("pure = LLM alone (no rules, no province list, no candidates); enum = LLM + province list only; full = rules + list + candidates + re-check.");
console.log("full match = province, district and ward all right (or rejected when it must be). wrong accept = an answer with the wrong province, or an answer for a non-address.");
if (process.env.VERBOSE) for (const r of rows) if (r.misses?.length) console.log(`\n${r.mode}: ${r.misses.length} misses\n${r.misses.join("\n")}`);
