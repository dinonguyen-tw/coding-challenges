// Address cache. L1: in-process LRU with a hard `max`, the only tier the hot path reads.
import { LRUCache } from "lru-cache";

/** null values are allowed (a cached "the model could not read it"); LRUCache itself cannot hold null. */
export interface AnswerCache<V> {
  get(key: string): V | null | undefined;
  set(key: string, value: V | null): void;
  entries(): IterableIterator<[string, V | null]>;
  readonly size: number;
}

const NONE = Symbol("none");

export function createCache<V extends object>(max: number): AnswerCache<V> {
  const l1 = new LRUCache<string, V | typeof NONE>({ max });
  return {
    get(key) {
      const v = l1.get(key);
      return v === NONE ? null : v;
    },
    set(key, value) { l1.set(key, value ?? NONE); },
    *entries() { for (const [k, v] of l1.entries()) yield [k, v === NONE ? null : v]; },
    get size() { return l1.size; },
  };
}
