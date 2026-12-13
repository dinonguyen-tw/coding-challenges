// R6: traceability. Every AC in spec/ac.yaml has tests; every test ID exists; every [ID] in tests/ is mapped.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

const root = new URL("../..", import.meta.url).pathname;
const spec = parse(readFileSync(join(root, "spec/ac.yaml"), "utf8"));
const found = new Set();
const scan = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) scan(p); else if (p.endsWith(".test.ts")) for (const m of readFileSync(p, "utf8").matchAll(/\[([A-Z]{2,5}-[A-Za-z0-9-]+)\]/g)) found.add(m[1]); } };
scan(join(root, "tests"));
// worked-example IDs are generated from the examples file
const ex = process.env.EXAMPLES;
if (ex) for (const b of JSON.parse(readFileSync(ex, "utf8"))) found.add(`EX-${b.name.toLowerCase().replace(/\s+/g, "-")}`);

let bad = 0; const mapped = new Set();
for (const ac of spec.acs ?? []) {
  const tests = ac.tests ?? [];
  if (!tests.length && !ac.perf) { console.log(`R6 ${ac.id} has no tests`); bad++; }
  for (const t of tests) { mapped.add(t); if (!found.has(t)) { console.log(`R6 ${ac.id} lists [${t}] but no test has that ID`); bad++; } }
}
for (const t of found) if (!mapped.has(t)) { console.log(`R6 test [${t}] is not mapped to any AC in spec/ac.yaml`); bad++; }
if (!bad) console.log(`${(spec.acs ?? []).length} ACs, ${found.size} test IDs, all mapped`);
process.exit(bad ? 1 : 0);
