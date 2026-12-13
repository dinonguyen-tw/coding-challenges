// Turns the vitest JSON report into agent-safe feedback: rule ID + symptom + one example.
// Never prints test code, assertion diffs or expected values. Full report stays in .gate/ (deny-read).
import { readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { parse } from "yaml";

const [reportPath] = process.argv.slice(2);
const root = new URL("../..", import.meta.url).pathname;
const report = JSON.parse(readFileSync(reportPath, "utf8"));
const acOf = new Map();
for (const ac of parse(readFileSync(join(root, "spec/ac.yaml"), "utf8")).acs ?? []) for (const t of ac.tests ?? []) if (!acOf.has(t)) acOf.set(t, ac.id);

const groups = new Map(); let passed = 0; let failed = 0;
for (const file of report.testResults ?? []) {
  if ((file.assertionResults ?? []).length === 0 && file.status === "failed") {
    const hidden = file.name.includes("/holdout/");
    console.log(`CRASH test file ${hidden ? "(holdout)" : basename(file.name)} failed to load - check that src/ compiles and exports the engine contract`);
    failed++; continue;
  }
  for (const a of file.assertionResults ?? []) {
    if (a.status === "passed") { passed++; continue; }
    if (a.status !== "failed") continue;
    failed++;
    const id = (a.title.match(/\[([^\]]+)\]/) ?? [])[1] ?? "UNTAGGED";
    const ac = acOf.get(id) ?? "AC-?";
    const symptom = a.title.replace(/\[[^\]]+\]\s*/, "");
    const scope = a.ancestorTitles?.length ? ` (${a.ancestorTitles.join(" > ")})` : "";
    const g = groups.get(ac) ?? []; g.push(`[${id}] ${symptom}${scope}`); groups.set(ac, g);
  }
}
for (const [ac, items] of [...groups].sort()) console.log(`FAIL ${ac}: ${items.length} test(s). e.g. ${items[0]}`);
console.log(`tests: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
