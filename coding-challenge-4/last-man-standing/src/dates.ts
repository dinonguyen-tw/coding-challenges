// Calendar days as integers (days since 1970-01-01, UTC). No clock: every date comes from an order or a data file.
const MS_PER_DAY = 86_400_000;

const toDayCache = new Map<string, number>();
const toIsoCache = new Map<number, string>();

export function toDay(iso: string): number {
  let d = toDayCache.get(iso);
  if (d === undefined) {
    const [y, m, dd] = iso.slice(0, 10).split("-").map(Number);
    d = Math.round(Date.UTC(y!, m! - 1, dd!) / MS_PER_DAY);
    toDayCache.set(iso, d);
  }
  return d;
}

export function toIso(day: number): string {
  let s = toIsoCache.get(day);
  if (s === undefined) {
    s = new Date(day * MS_PER_DAY).toISOString().slice(0, 10);
    toIsoCache.set(day, s);
  }
  return s;
}

/** R4: a rule with this effective day applies to an order (or pickup) on `day`. No effective day = never. */
export function ruleActive(effectiveDay: number | null | undefined, day: number): boolean {
  return effectiveDay !== null && effectiveDay !== undefined && day >= effectiveDay;
}

/** R4: the one "latest board on or before the date" lookup, for every dated board (fuel, capacity). */
export function latestOnOrBefore<T extends { day: number }>(boards: readonly T[], day: number): T | undefined {
  let found: T | undefined;
  for (const b of boards) {
    if (ruleActive(b.day, day)) found = b;
    else break;
  }
  return found;
}
