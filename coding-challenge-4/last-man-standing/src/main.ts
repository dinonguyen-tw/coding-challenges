import { createInterface } from "node:readline";
import { createEngine } from "./engine.js";
import type { Order } from "./types.js";

// Reads one JSON order per line from stdin, writes one quote per line. Data dir = argv[2] or ./data.
const engine = createEngine(process.argv[2] ?? "data");
const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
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
rl.on("line", (line) => {
  lineNo++;
  if (!line.trim()) return;
  const order = parseOrder(line);
  if (!order) { process.stderr.write(`skipped line ${lineNo}: not an order\n`); return; }
  buf.push(JSON.stringify(engine.quote(order)));
  if (buf.length >= 10_000) flush();
});
rl.on("close", flush);
