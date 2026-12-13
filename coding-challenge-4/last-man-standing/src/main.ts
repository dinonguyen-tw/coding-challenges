import { existsSync } from "node:fs";
import { createInterface } from "node:readline";
import { createEngine } from "./engine.js";
import { loadAddressFixer, recheckOrder } from "./recheck.js";
import type { Order } from "./types.js";

// Reads one JSON order per line from stdin, writes one quote per line.
// Data dir = first argument, else ./data, else ../data (the challenge folder, when run from the team folder).
// --recheck (or CC4_ADDRESS_RECHECK=1): an order about to be rejected for its address is read again by address-llm/.
const args = process.argv.slice(2);
const dataDir = args.find((a) => !a.startsWith("--")) ?? (existsSync("data") ? "data" : "../data");
const engine = createEngine(dataDir);
const recheck = args.includes("--recheck") || process.env.CC4_ADDRESS_RECHECK === "1";
const lines = (): ReturnType<typeof createInterface> => createInterface({ input: process.stdin, crlfDelay: Infinity });
let buf: string[] = [];
const flush = (): void => { if (buf.length) { process.stdout.write(buf.join("\n") + "\n"); buf = []; } };

/** A line as an order, or null when it is not one. The brief promises valid lines; a bad one must not end the run. */
function parseOrder(line: string): Order | null {
  try {
    const v = JSON.parse(line) as Order | null;
    return typeof v?.order_id === "string" ? v : null;
  } catch {
    return null;
  }
}

let lineNo = 0;
function next(line: string): Order | null {
  lineNo++;
  if (!line.trim()) return null;
  const order = parseOrder(line);
  if (!order) process.stderr.write(`skipped line ${lineNo}: not an order\n`);
  return order;
}

if (!recheck) {
  // Hot path, unchanged: no await per order.
  const rl = lines();
  rl.on("line", (line) => {
    const order = next(line);
    if (!order) return;
    buf.push(JSON.stringify(engine.quote(order)));
    if (buf.length >= 10_000) flush();
  });
  rl.on("close", flush);
} else {
  const fixer = await loadAddressFixer(dataDir); // before reading stdin: readline drops lines sent while we wait
  for await (const line of lines()) {
    const order = next(line);
    if (!order) continue;
    buf.push(JSON.stringify(engine.quote(fixer ? await recheckOrder(engine, fixer, order) : order)));
    if (buf.length >= 10_000) flush();
  }
  flush();
}
