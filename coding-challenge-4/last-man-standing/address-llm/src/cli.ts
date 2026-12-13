// ./address.sh [data_dir] [--orders] [--model M] [--no-llm] [--cache FILE]
//   text mode (default): one messy address per line in, one Resolution JSON per line out.
//   --orders: orders JSONL in, orders JSONL out (pipe into ./run.sh). An address given as a string, or with a province
//   the engine does not know, is rewritten as {province, district, ward}; one that cannot be read keeps its text as
//   province, so the engine rejects it with UNKNOWN_PROVINCE.
import { createInterface } from "node:readline";
import { loadBook } from "./book.js";
import { squash } from "./fold.js";
import { connectOllama } from "./llm.js";
import { createResolver, type Resolution } from "./resolver.js";

const args = process.argv.slice(2);
const flag = (name: string): boolean => args.includes(name);
const value = (name: string): string | undefined => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const positional = args.filter((a, i) => !a.startsWith("--") && !["--model", "--cache"].includes(args[i - 1] ?? ""));
const book = loadBook(positional[0] ?? "data");
const known = new Set(book.provinces.map(squash));
interface Address { province: string; district?: string | null; ward?: string | null }

const off = flag("--no-llm") || process.env.CC4_LLM === "off";
const { client, reason } = off ? { client: null, reason: "LLM fallback off (--no-llm)" } : await connectOllama({ model: value("--model") });
process.stderr.write(`address: ${client ? reason : `${reason}; rules only`}\n`);
const resolver = createResolver(book, { llm: client, cacheFile: value("--cache") ?? ".address-cache.json" });

const toText = (a: unknown): string | null => {
  if (typeof a === "string") return a;
  if (typeof a !== "object" || a === null) return null;
  const addr = a as Address & { raw?: unknown };
  if (typeof addr.raw === "string") return addr.raw;
  if (typeof addr.province === "string" && known.has(squash(addr.province))) return null; // already clean
  return [addr.ward, addr.district, addr.province].filter((x) => typeof x === "string" && x.trim()).join(", ");
};
const toAddress = (r: Resolution): Address => (r.district ? { province: r.province, district: r.district, ward: r.ward } : { province: r.province, ward: r.ward });

const out: string[] = [];
const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
for await (const line of rl) {
  if (!line.trim()) continue;
  if (!flag("--orders")) { out.push(JSON.stringify(await resolver.resolve(line.trim()))); continue; }
  const order = JSON.parse(line) as Record<string, unknown>;
  for (const side of ["from", "to"] as const) {
    const text = toText(order[side]);
    if (text) order[side] = toAddress(await resolver.resolve(text));
  }
  out.push(JSON.stringify(order));
  if (out.length >= 10_000) { process.stdout.write(out.join("\n") + "\n"); out.length = 0; }
}
if (out.length) process.stdout.write(out.join("\n") + "\n");
resolver.save();
