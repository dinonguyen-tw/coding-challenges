import { createInterface } from "node:readline";
import { createEngine } from "./engine.js";
import type { Order } from "./types.js";

// Reads one JSON order per line from stdin, writes one quote per line. Data dir = argv[2] or ./data.
const engine = createEngine(process.argv[2] ?? "data");
const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
let buf: string[] = [];
const flush = (): void => { if (buf.length) { process.stdout.write(buf.join("\n") + "\n"); buf = []; } };

rl.on("line", (line) => {
  if (!line.trim()) return;
  buf.push(JSON.stringify(engine.quote(JSON.parse(line) as Order)));
  if (buf.length >= 10_000) flush();
});
rl.on("close", flush);
