---
name: cc4-domain
description: Domain rules and traps of the CC4 quote engine (lanes, names, fees, fuel surcharge, dispatch, merger day, backward compatibility, distance, duplicates, scale). Use whenever reading, explaining, testing or changing pricing, dispatch, merger or distance logic.
---

# CC4 domain

Source of truth: `docs/rules.md` (rules in words) and the brief `../README.md`. Output contract: `src/types.ts`. AC → tests: `spec/ac.yaml`.

Pipeline, one function per step:
normalise names → input checks → convert addresses by date → lane → chargeable weight → base fee → surcharge → total → dispatch (hub, pickup, promised).

Traps that cost points:
- Judges run their own data folder. No fee, name, date, km or capacity in `src/`. The merger date is `effective_from` of `mapping.csv`; the distance date is `effective_from` of `roads.json`.
- No clock. The order date picks the rule set. Fuel board by order date; capacity board by pickup day.
- Three roundings only: volume up, surcharge down, total half up to 1,000. Whole numbers everywhere.
- Input checks in fixed order, each on both addresses before the next. `1500.0` is a whole number; `"1500"`, `true`, `null`, `1.5` are not.
- Prefix drop only when a dot or space follows: "Q.1" = "Quận 1", "HCM" is not Hồ Chí Minh.
- Before the merger: no conversion, ward unused, district required. After: old format must be a mapping row; new format (no district) must be a new address.
- An old order that slips past the merger keeps its price but takes room in the hub of its pickup day.
- TOO_HEAVY compares with capacity on the order date and is the last check; NO_ROUTE comes after the mapping checks.
- Duplicates echo the first line with `duplicate: true` and take no room, even if the order differs.
- Distance: shortest route between depots (Dijkstra, cached per pair); a depot missing from roads.json has no route.
- 1,000,000 orders < 60 s: stream lines, load data once.
