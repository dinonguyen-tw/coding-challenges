# Last Man Standing - Coding Challenge #4: Merger Day

A quote engine for Mini Delivery/works: one JSON order per line in, one quote per line out. TypeScript on Node.

## Team members

- Dino ([@Dino-000](https://github.com/Dino-000))

## How to run

Needs Node 20 or later (developed on Node 24) and bash. From the challenge folder (`coding-challenge-4/`):

```bash
./last-man-standing/run.sh data < orders.jsonl > quotes.jsonl
```

`run.sh [data_dir]` reads `./data` when no folder is given, else `../data` (so it also works from the team folder). On a fresh clone it first runs `npm ci` (network needed once) and compiles; that output goes to stderr.

From the team folder:

| Command | What it does |
| --- | --- |
| `make install` | install dependencies |
| `make examples` | run `examples/worked-examples.json` through `run.sh` and compare (the one command) |
| `make gate` | lint, typecheck, guards and all tests |
| `make perf` | 1,000,000 orders, must finish under 60 s |
| `./run.sh ../data --recheck` | bonus: read a messy address again before rejecting the order (see below) |
| `make eval-address` | bonus: accuracy of the address reader, rules only and per local model |

Measured on an Apple M5 Pro with Node 24: 1,000,000 orders in about 2.9 s.

## How the engine works

```mermaid
flowchart TD
    D[(data folder)] -->|loaded once| E
    I[stdin: one order per line] --> S{order_id seen?}
    S -->|yes| R[first quote again, duplicate true]
    S -->|no| C[input checks]
    subgraph E[createEngine]
      C --> A[addresses by order date<br/>mapping from the merger date]
      A --> L[lane]
      L --> V[route: vehicle, km, extra days]
      V --> W[chargeable weight and base fee]
      W --> F[fuel surcharge and total]
      F --> P[dispatch: hub, pickup day, TOO_HEAVY]
    end
    P --> O[stdout: one quote per line]
    R --> O
    P -.-> ST[(run state<br/>first quote per order_id<br/>grams used per hub and day)]
```

A failed check at any step ends in a rejected quote with its reason.

| File | What is in it |
| --- | --- |
| `src/engine.ts` | the pipeline that calls the steps in order, and the first quote per `order_id` |
| `src/input.ts` | the input checks and their order |
| `src/address.ts` | addresses before and after the merger |
| `src/pricing.ts` | lane, chargeable weight, base fee, surcharge, total |
| `src/route.ts` | shortest route and the vehicle it picks |
| `src/dispatch.ts` | hub, capacity used and pickup day |
| `src/data.ts` | loads and indexes the data files |
| `src/names.ts` | the one function that normalises every name |
| `src/dates.ts` | dates as integers, "is this rule active", "latest board on or before" |
| `src/main.ts` | streaming input and output |

## Own road map (bonus)

[`tools/roads/`](tools/roads/) builds a `roads.json` that joins all 63 provinces from OpenStreetMap data, with
driving distances from OSRM and only roads that stay in Vietnam. The engine itself is unchanged; its README says
where every value comes from and how to run with this map.

## Messy addresses with a local LLM (bonus)

[`address-llm/`](address-llm/README.md) turns text like `F12 Q.Go Vap TPHCM` or `Saigon Q1` into
`{province, district, ward}`.

- **Off by default.** `./run.sh ../data --recheck` turns it on. Then the engine calls it **only** for an order it would
  reject for its address (`UNKNOWN_PROVINCE`, `MISSING_DISTRICT`, `UNKNOWN_WARD`, `UNKNOWN_NEW_ADDRESS`), and uses the
  fixed address only if it passes the same checks. Valid orders never reach it.
- **Rules first, LLM second.** Rules handle missing diacritics, `q1`, `p.`, `F12` and initials built from the data. A
  local model (Ollama: qwen2.5:7b or llama3.1:8b) reads only what the rules cannot, with temperature 0 and JSON output
  limited to the provinces in `provinces.json`. Every answer is checked against the data again, so the model cannot
  invent a place. Without Ollama it uses the rules only.
- **Separate folder.** It imports nothing from the engine; the engine loads it at run time.
- **Measured, not assumed.** `make eval-address` runs 103 messy addresses (14 must be rejected), and runs each model
  also without any help from our data, to show what the model works out by itself. Rules alone: 59% exactly right,
  0 wrong answers, 14/14 rejects.

## Merger date: what we do and why

The merger date is read from `effective_from` in `mapping.csv`. The date on the order picks the rule set; nothing reads the clock.

| | Order dated before the merger | Order dated on or after |
| --- | --- | --- |
| Addresses | used as written, district required | converted through the mapping (old and new formats both work) |
| `LOCAL` means | same province and district | same province and ward |
| Motorbike hub | the hub its province has on the **pickup day** | the new province |

- **Old orders are never converted.** Conversion happens in one place, `toPlace`, and returns early for an old date. That keeps their price identical to a world without the mapping.
- **Only dispatch looks ahead.** An old order that slips past the merger takes room in the hub that exists on that day, while its lane and price stay the same.
- **Old and new addresses meet in one shape.** Both become the same place (province, ward, depot) before pricing, so they cannot quote differently.
- **One date mechanism.** Merger, distance rule, fuel boards and capacity boards all go through `src/dates.ts`, so a new dated rule is one more date from a data file.

## Scale: 20,000,000 orders in one day on several machines

The average is about 230 orders per second; the hard part is peaks and keeping the answers identical to a single run.

| Step | Parallel? | Why |
| --- | --- | --- |
| parsing, input checks, address conversion, lane, route, pricing | yes, any order can go to any worker | depends only on the order and the data files |
| duplicate check | in parallel across `order_id` partitions, in arrival order inside one | the first occurrence wins |
| dispatch | in parallel across hubs, in arrival order inside one | each order changes the room left for the next |
| output | yes, sorted back by sequence number if order matters | |

- **Arrival order** is fixed once, at ingest: every order gets a sequence number and goes to a durable, partitioned log. A hub owner must apply orders in that order even when upstream pricing workers finish out of order.
- **Partitions for dispatch**: truck hubs are regions. Motorbike orders are partitioned by the **new** province, so one owner holds both the old hubs and the new hub of the provinces that merge. That matters for orders that slip past the merger. This works because all wards of an old province go to one new province.
- **Duplicates** are filtered before dispatch, so a duplicate never takes capacity.
- **State**: the first quote per `order_id` in a durable key-value store partitioned by `order_id`; grams used per hub and day in the memory of the hub's owner, rebuilt after a crash from the log and a checkpoint. The data files are read-only and copied to every worker.
- **Hot partition**: a busy hub such as Hồ Chí Minh cannot be split without changing who gets the last room, so it stays with one owner.

Today's program is one process with all state in memory. It would not reach 20,000,000 distinct orders as it is: a JavaScript `Map` holds only about 16.7 million entries, so the duplicate store would have to move out first.

## Design decisions and trade-offs

- **TypeScript and Node**: strict types for the output contract, line streaming built in. Trade-off: `run.sh` needs an install and compile step.
- **All state in memory**: simple and fast for one run. Trade-off: nothing survives a restart, and see the scale limit above.
- **Money in whole numbers**, rounded in exactly three places.
- **Shortest route with a simple Dijkstra, cached per depot pair**: there are at most 63 depots, so a priority queue would add code and little speed.
- **Nothing from the data is in the code.** A guard in the gate and tests on generated data with other dates and values check this.
- **Bad input lines** (not promised to occur) are reported on stderr and skipped, so one of them does not end the run.

## Tests

`make gate` runs them all.

- `tests/examples.test.ts`: the worked examples.
- `tests/required.test.ts`: the five tests the brief asks for (both backward compatibility rules, a hub that fills up, a duplicate, an indirect route).
- `tests/unit/`: rounding, blocks, surcharge cap, `TOO_HEAVY` boundary, slip past the merger, `NO_ROUTE`, bad lines.
- `tests/property.test.ts`: output shape, determinism, duplicates, on generated data.
- `tests/robustness.test.ts`: `run.sh` with no arguments, "TP . X".
- `tests/address/`: the address reader and recheck before reject (a fake LLM; every worked example written messy gets the same quote).
- `tests/rc/`: tests added by rule changes. `tests/holdout/`: tests the coding agents may not read.

## How we worked with AI

We used Claude Code inside a small harness: the agent writes, scripts decide when it is done.

**What we gave it**: [AGENTS.md](AGENTS.md), [CLAUDE.md](CLAUDE.md), the subagents and skills in [.claude/](.claude/), the rules in words in [docs/rules.md](docs/rules.md) and the AC-to-test map in [spec/ac.yaml](spec/ac.yaml).

**What it did**: it helped write the harness, then built the engine in one rule-change run: normalise the request, write failing tests, code until the gate is green, review in a fresh session. It also drafted the later unit tests and this README.

**What we did**: we confirmed the request, decided what to do when a test contradicted a rule, read the review findings and chose which to fix, and had harness faults fixed instead of resetting good code. The row by row record is in [docs/ai-log.md](docs/ai-log.md).

**How we checked**: the gate (lint, types, a guard against data values in the code, path permissions per role, AC coverage, tests), a performance run, and a fresh reviewer agent against a fixed checklist.

**One mistake it made**: the first engine passed its tests but still crashed the whole run on a `null` province, and rescanned every full day in the pickup search (quadratic). The fresh reviewer found both among [8 issues](docs/ai-evidence/rc-20261213-110945/review-1-failed.json); we kept 6 and skipped 2 that the brief already answers. After another coding round a second review passed.

## Challenges and what we learned

- A test written by one agent contradicted a brief rule (invented addresses on the merger date). The coding agent stopped and named the test; we replaced the addresses with real mapping rows.
- Our own harness had bugs that looked like code failures. A gate is code and needs tests too (`make selftest`).

## With more time

- Move the duplicate store and hub counters out of process, as in the scale answer.
- Run `make eval-address` with more local models and a larger set of real messy addresses.
