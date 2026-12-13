// Prints the last top-level JSON object found in a file (agents sometimes wrap JSON in prose or fences).
// Usage: node extract-json.mjs <file> [requiredKey ...]   exit 1 if none parses or a key is missing.
import { readFileSync } from "node:fs";

const [file, ...keys] = process.argv.slice(2);
const text = readFileSync(file, "utf8");
const objects = [];
let depth = 0; let start = -1; let inStr = false; let esc = false;
for (let i = 0; i < text.length; i++) {
  const c = text[i];
  if (inStr) { if (esc) esc = false; else if (c === "\\") esc = true; else if (c === '"') inStr = false; continue; }
  if (c === '"' && depth > 0) inStr = true;
  else if (c === "{") { if (depth === 0) start = i; depth++; }
  else if (c === "}" && depth > 0) { depth--; if (depth === 0) objects.push(text.slice(start, i + 1)); }
}
for (const o of objects.reverse()) {
  try {
    const v = JSON.parse(o);
    if (keys.every((k) => k in v)) { console.log(JSON.stringify(v, null, 2)); process.exit(0); }
  } catch { /* try the previous one */ }
}
console.error(`no JSON object with keys [${keys.join(", ")}] in ${file}`);
process.exit(1);
