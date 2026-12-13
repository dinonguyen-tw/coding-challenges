// Address cache, two tiers.
// L1: in-process LRU with a hard `max`. The hot path reads only this.
// L2: SQLite file (node:sqlite). Preloaded into L1 at start, written through on every new answer, read only on an
//     L1 miss when SQLite may hold more than L1 (it did not fit at start, or L1 has evicted since), which is about to
//     cost an LLM call anyway. A brand-new key never touches SQLite on read. No SQLite in this Node = L1 only, with a note on stderr.
import { createRequire } from "node:module";
import { LRUCache } from "lru-cache";

export interface CacheStats { l1Hits: number; l2Reads: number; l2Writes: number }

/** null values are allowed (a cached "the model could not read it"); LRUCache itself cannot hold null. */
export interface AnswerCache<V> {
  get(key: string): V | null | undefined;
  set(key: string, value: V | null): void;
  stats(): CacheStats;
  readonly size: number;
}

type Sqlite = typeof import("node:sqlite");

function openSqlite(file: string): InstanceType<Sqlite["DatabaseSync"]> | null {
  try {
    const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as Sqlite;
    const db = new DatabaseSync(file);
    db.exec("PRAGMA journal_mode = WAL; CREATE TABLE IF NOT EXISTS answers (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
    return db;
  } catch (e) {
    process.stderr.write(`address cache: no SQLite (${(e as Error).message}); memory only\n`);
    return null;
  }
}

const NONE = Symbol("none");

export function createCache<V extends object>(max: number, file?: string): AnswerCache<V> {
  let spilled = false; // true once SQLite holds keys that L1 does not
  const l1 = new LRUCache<string, V | typeof NONE>({ max, dispose: (_v, _k, reason) => { if (reason === "evict") spilled = true; } });
  const stats: CacheStats = { l1Hits: 0, l2Reads: 0, l2Writes: 0 };
  const db = file ? openSqlite(file) : null;
  const read = db?.prepare("SELECT value FROM answers WHERE key = ?");
  // INSERT OR REPLACE gives the row a new rowid, so rowid order = most recently written last.
  const write = db?.prepare("INSERT OR REPLACE INTO answers (key, value) VALUES (?, ?)");
  const decode = (json: string): V | typeof NONE => (JSON.parse(json) as V | null) ?? NONE;

  if (db) {
    const total = (db.prepare("SELECT count(*) AS n FROM answers").get() as { n: number }).n;
    spilled = total > max;
    const rows = db.prepare("SELECT key, value FROM answers ORDER BY rowid DESC LIMIT ?").all(max) as { key: string; value: string }[];
    for (const row of rows.reverse()) l1.set(row.key, decode(row.value)); // newest last = most recently used
  }

  return {
    get(key) {
      let v = l1.get(key);
      if (v !== undefined) stats.l1Hits++;
      else if (read && spilled) {
        const row = read.get(key) as { value: string } | undefined;
        stats.l2Reads++;
        if (row) { v = decode(row.value); l1.set(key, v); }
      }
      return v === NONE ? null : v;
    },
    set(key, value) {
      l1.set(key, value ?? NONE);
      if (write) { write.run(key, JSON.stringify(value)); stats.l2Writes++; }
    },
    stats: () => ({ ...stats }),
    get size() { return l1.size; },
  };
}
