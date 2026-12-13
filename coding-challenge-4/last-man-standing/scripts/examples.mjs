// Runs every block of the worked examples through ./run.sh (fresh process = empty hubs) and diffs the output.
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const [examplesPath, dataDir] = process.argv.slice(2);
const blocks = JSON.parse(readFileSync(examplesPath, "utf8"));
let failed = 0;
for (const b of blocks) {
  const input = b.orders.map((o) => JSON.stringify(o)).join("\n") + "\n";
  const r = spawnSync("./run.sh", [dataDir], { input, encoding: "utf8" });
  const got = r.stdout.trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
  const diffs = [];
  b.expected.forEach((e, i) => {
    for (const k of Object.keys(e)) {
      if (JSON.stringify(got[i]?.[k]) !== JSON.stringify(e[k])) diffs.push(`${e.order_id}.${k}: got ${JSON.stringify(got[i]?.[k])} want ${JSON.stringify(e[k])}`);
    }
  });
  if (got.length !== b.expected.length) diffs.push(`lines: got ${got.length} want ${b.expected.length}`);
  console.log(`${diffs.length ? "FAIL" : "PASS"} ${b.name}${diffs.length ? "\n  " + diffs.slice(0, 4).join("\n  ") : ""}`);
  if (diffs.length) failed++;
}
console.log(`${blocks.length - failed}/${blocks.length} example blocks pass`);
process.exit(failed ? 1 : 0);
