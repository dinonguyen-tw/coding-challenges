// Address cache: an in-process LRU with a hard `max`. Memory only: a restart starts empty.
import { LRUCache } from "lru-cache";

export interface CacheStats { l1Hits: number }

/** null values are allowed (a cached "the model could not read it"); LRUCache itself cannot hold null. */
export interface AnswerCache<V> {
  get(key: string): V | null | undefined;
  set(key: string, value: V | null): void;
  stats(): CacheStats;
  readonly size: number;
}

const NONE = Symbol("none");

export function createCache<V extends object>(max: number): AnswerCache<V> {
  const l1 = new LRUCache<string, V | typeof NONE>({ max });
  const stats: CacheStats = { l1Hits: 0 };
  return {
    get(key) {
      const v = l1.get(key);
      if (v !== undefined) stats.l1Hits++;
      return v === NONE ? null : v;
    },
    set(key, value) { l1.set(key, value ?? NONE); },
    stats: () => ({ ...stats }),
    get size() { return l1.size; },
  };
}
