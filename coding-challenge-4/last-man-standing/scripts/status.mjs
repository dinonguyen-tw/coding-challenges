// Project status for the SessionStart hook and the /status skill.
// Reads the last gate run (.gate/), spec/ac.yaml, git and .claude/state. Prints a short block and ONE next step.
import { existsSync, readFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { parse } from "yaml";

const root = new URL("..", import.meta.url).pathname;
process.chdir(root);
const sh = (c) => { try { return execSync(c, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch { return ""; } };
const read = (f) => (existsSync(f) ? readFileSync(f, "utf8") : "");

const spec = parse(read("spec/ac.yaml"));
const gateLog = read(".gate/session-start.log") || read(".gate/vitest.log");
const report = existsSync(".gate/vitest.json") ? JSON.parse(read(".gate/vitest.json")) : null;

// test ID -> passed?
const result = new Map();
for (const f of report?.testResults ?? []) for (const a of f.assertionResults ?? []) {
  const id = (a.title.match(/\[([^\]]+)\]/) ?? [])[1];
  if (id) result.set(id, (result.get(id) ?? true) && a.status === "passed");
}
const exIds = [...result.keys()].filter((k) => k.startsWith("EX-"));
const acState = (spec.acs ?? []).map((ac) => {
  const ids = ac.tests ?? [];
  const known = ids.filter((t) => result.has(t));
  const pass = known.filter((t) => result.get(t)).length;
  return { id: ac.id, title: ac.title, pass, total: ids.length, done: known.length === ids.length && pass === ids.length && ids.length > 0, perf: !!ac.perf };
});

const out = [];
const staticSteps = ["lint", "typecheck", "literals", "protected", "ac-coverage"].map((s) => (gateLog.includes(`FAIL ${s}`) ? `${s} RED` : null)).filter(Boolean);
out.push(`Gate: ${gateLog.includes("GATE: GREEN") ? "GREEN" : "RED"}${staticSteps.length ? ` (static: ${staticSteps.join(", ")})` : ""}`);
out.push(`ACs: ${acState.map((a) => `${a.id} ${a.done ? "done" : `${a.pass}/${a.total}`}`).join(" | ")}`);
if (exIds.length) out.push(`Worked examples: ${exIds.filter((k) => result.get(k)).length}/${exIds.length} pass`);

const current = read(".claude/state/current").trim();
const humanNeeded = existsSync(".claude/state/human-needed");
const failed = sh("git branch --list 'rc-failed/*' --format='%(refname:short)'").split("\n").filter(Boolean);
const dirty = sh("git status --porcelain -- .").split("\n").filter(Boolean).length;
const todo = (read("docs/ai-log.md").match(/TODO human/g) ?? []).length;
const last = sh("git log -1 --format='%h %s'");
out.push(`Git: ${last || "no commits"}; ${dirty} uncommitted file(s)${failed.length ? `; failed changes kept on ${failed.join(", ")}` : ""}`);
if (todo) out.push(`ai-log: ${todo} row(s) still need the human column`);

let next;
if (staticSteps.length) next = "Static gate is red. Run `make gate`, fix the failing static step first (never by editing tests or data).";
else if (current && humanNeeded) next = `Change ${current} stopped and needs the human. Show them .ai-runs/${current}/ (gate-last.txt, review.json) and ask how to proceed.`;
else if (current) next = `Change ${current} is in progress. Continue it with the rule-change skill from the step its files show (.ai-runs/${current}/).`;
else if (dirty) next = "There are uncommitted changes. Ask the user whether to keep them before starting new work.";
else {
  const order = spec.build_order ?? acState.map((a) => a.id);
  const todoAc = order.map((id) => acState.find((a) => a.id === id)).find((a) => a && !a.done && !a.perf);
  const perfAc = acState.find((a) => a.perf && !a.done);
  if (todoAc) next = `Build ${todoAc.id} (${todoAc.title}) with /next-ac, after the user agrees.`;
  else if (perfAc) next = `All functional ACs pass. Run \`make perf\` for ${perfAc.id}, then practise the live rule change: /rule-change <text> live on a throwaway branch.`;
  else next = "Everything is green. Suggest practising the live rule change, or filling the ai-log human column with /ai-log.";
}
out.push(`NEXT STEP: ${next}`);
out.push("Skills: /next-ac, /rule-change <text> [live], /ai-log. Rules: AGENTS.md, docs/rules.md.");
console.log(out.join("\n"));
