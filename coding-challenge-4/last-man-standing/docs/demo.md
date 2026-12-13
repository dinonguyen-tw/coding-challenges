# Demo plan (10-15 minutes)

| Time | Show | Point to make |
| --- | --- | --- |
| 1 min | the problem | one order, two sets of rules, picked by the order date |
| 2 min | `make examples`, then `make perf` | it is correct on the examples and fast |
| 3 min | README diagram, `toPlace`, `dispatch` | old orders are not converted; only dispatch looks ahead |
| 2 min | scale table in the README | what runs in parallel, what keeps arrival order, where state lives |
| 2 min | `docs/ai-log.md`, first review | the tests were green and the reviewer still found 8 issues |
| 10 min | the judge's rule change | `/rule-change <rule> live` |

## Before the day

- Run `make install && make gate` on the demo laptop (the first install needs network).
- Rehearse `/rule-change <text> live` on a throwaway branch, target under 7 minutes. Samples are in `docs/ai-plan.md`.
- Keep a manual fallback: write the test, change `src/`, run `make gate`.

## Questions to expect

- Why is an old order not converted? Its price must not change, and conversion would change lane and `LOCAL`.
- Why partition motorbike dispatch by new province? A slipping order moves from the old hub to the new one.
- What breaks first at 20,000,000? The in-memory `Map` of first quotes, at about 16.7 million entries.
- What if a direct road is longer than a detour? The shortest route counts.
