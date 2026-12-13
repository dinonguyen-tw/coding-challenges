// Distance rule (AC-10): shortest route between depots, cached per pair; the distance picks the vehicle and adds days.
import type { Place } from "./address.js";
import type { Data, Vehicle } from "./data.js";
import { ruleActive } from "./dates.js";
import { normalise } from "./names.js";
import type { Lane } from "./types.js";

export interface Route { vehicle: Vehicle; km: number | null; extraDays: number }

function shortestRoute(graph: Map<string, Map<string, number>>, a: string, b: string): number | null {
  if (a === b) return 0;
  if (!graph.has(a) || !graph.has(b)) return null;
  const dist = new Map<string, number>([[a, 0]]);
  const done = new Set<string>();
  for (;;) {
    let cur: string | null = null;
    for (const [k, v] of dist) if (!done.has(k) && (cur === null || v < dist.get(cur)!)) cur = k;
    if (cur === null) return null;
    if (cur === b) return dist.get(cur)!;
    done.add(cur);
    for (const [next, km] of graph.get(cur) ?? []) {
      const d = dist.get(cur)! + km;
      if (!done.has(next) && d < (dist.get(next) ?? Infinity)) dist.set(next, d);
    }
  }
}

export function createRouter(data: Data): (lane: Lane, from: Place, to: Place, day: number) => Route | "NO_ROUTE" {
  const routes = new Map<string, number | null>();

  const distance = (a: string, b: string): number | null => {
    const key = a < b ? `${a}|${b}` : `${b}|${a}`;
    if (!routes.has(key)) routes.set(key, shortestRoute(data.roads!.graph, normalise(a), normalise(b)));
    return routes.get(key)!;
  };

  return function routeOf(lane: Lane, from: Place, to: Place, day: number): Route | "NO_ROUTE" {
    if (!data.roads || !ruleActive(data.roads.day, day)) return { vehicle: data.fees.lanes[lane].vehicle, km: null, extraDays: 0 };
    const km = distance(from.depot, to.depot);
    if (km === null) return "NO_ROUTE";
    return {
      vehicle: km <= data.roads.motorbikeMaxKm ? "motorbike" : "truck",
      km,
      extraDays: Math.floor(km / data.roads.extraDayKm),
    };
  }
}
