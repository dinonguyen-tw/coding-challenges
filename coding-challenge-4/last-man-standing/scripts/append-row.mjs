// Inserts a markdown table row right under the header separator of the first table with N columns.
// Usage: node append-row.mjs <file> <columns> <cell1> <cell2> ...   (newest row first)
import { readFileSync, writeFileSync } from "node:fs";

const [file, n, ...cells] = process.argv.slice(2);
const sep = "|" + " --- |".repeat(Number(n));
const lines = readFileSync(file, "utf8").split("\n");
const at = lines.findIndex((l) => l.trim() === sep);
if (at < 0) { console.error(`no ${n}-column table in ${file}`); process.exit(1); }
lines.splice(at + 1, 0, `| ${cells.map((c) => c.replace(/\|/g, "/").replace(/\n/g, " ")).join(" | ")} |`);
writeFileSync(file, lines.join("\n"));
