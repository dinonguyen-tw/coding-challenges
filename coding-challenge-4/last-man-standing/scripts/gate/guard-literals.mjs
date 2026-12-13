// R1/R2: src/ must not contain values copied from the data folder, nor any date literal.
// Usage: node guard-literals.mjs <srcDir> <dataDir>
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, extname } from "node:path";

const [srcDir, dataDir] = process.argv.slice(2);
const here = new URL(".", import.meta.url).pathname;
const allow = JSON.parse(readFileSync(join(here, "allowlist.json"), "utf8"));
const norm = (s) => s.normalize("NFC").trim().toLowerCase();
const strings = new Map(); const numbers = new Map();
const add = (v, file) => {
  if (typeof v === "string" && v.trim().length >= 2 && !allow.strings.includes(v)) strings.set(norm(v), file);
  if (typeof v === "number" && Math.abs(v) > allow.maxFreeNumber && !allow.numbers.includes(v)) numbers.set(v, file);
};
const isSchemaKey = (k) => /^[a-z0-9_]+$/.test(k); // snake_case field names are schema, not data
const walk = (v, file) => {
  if (Array.isArray(v)) v.forEach((x) => walk(x, file));
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) {
    if (allow.dataKeysAreValues.includes(file) && !isSchemaKey(k)) add(k, file); // province / region names used as keys
    walk(x, file);
  }
  else add(v, file);
};
for (const f of readdirSync(dataDir)) {
  const p = join(dataDir, f);
  if (f.endsWith(".json")) walk(JSON.parse(readFileSync(p, "utf8")), f);
  if (f.endsWith(".csv")) readFileSync(p, "utf8").trim().split(/\r?\n/).slice(1).forEach((l) => l.split(",").forEach((c) => add(c.trim(), f)));
}
const files = [];
const scan = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) scan(p); else if ([".ts", ".js", ".mjs"].includes(extname(p))) files.push(p); } };
scan(srcDir);
let bad = 0;
for (const file of files) {
  const lines = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " ")).split("\n");
  lines.forEach((raw, i) => {
    const line = raw.replace(/\/\/.*$/, "");
    for (const m of line.matchAll(/(["'`])((?:\\.|(?!\1).)*)\1/g)) {
      const s = m[2];
      if (/\d{4}-\d{2}-\d{2}/.test(s)) { console.log(`R2 ${file}:${i + 1} date literal "${s}" - read dates from data`); bad++; }
      else if (strings.has(norm(s))) { console.log(`R1 ${file}:${i + 1} literal "${s}" comes from data (${strings.get(norm(s))})`); bad++; }
    }
    for (const m of line.replace(/(["'`])(?:\\.|(?!\1).)*\1/g, "").matchAll(/(?<![\w.])(\d[\d_]*)(?![\w.])/g)) {
      const n = Number(m[1].replace(/_/g, ""));
      if (numbers.has(n)) { console.log(`R1 ${file}:${i + 1} number ${m[1]} matches a value in data (${numbers.get(n)})`); bad++; }
    }
  });
}
process.exit(bad ? 1 : 0);
