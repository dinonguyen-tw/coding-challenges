# AI log

Evidence for "Working with AI" (brief 3.1): what we gave the assistant, what it did, what we did, how we checked it.
`scripts/wf.sh` appends one row per change; a human fills the "human" column before the commit is pushed.

## Instruction files given to the assistant

| File | Purpose |
| --- | --- |
| `AGENTS.md` | goal, commands, forbidden paths, definition of done (every agent reads it) |
| `CLAUDE.md` | Claude Code entry: imports AGENTS.md, session start, skill map |
| `.claude/agents/*.md` | subagents: normalize, spec-test, coder, reviewer |
| `.claude/skills/*/SKILL.md` | workflow and knowledge skills (rule-change, ai-log, cc4-domain) |
| `docs/rules.md`, `spec/ac.yaml` | domain rules in words, AC → test IDs |
| `.claude/settings.json`, `.claude/hooks/` | permissions (deny-read on gate and holdout) and hooks |

## Runs

| Date | Change | Rule | Agent | Outcome | Human | Evidence |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-13 | submission prep | run.sh installs dependencies on a fresh clone; region names from data are normalised; a bad input line is skipped; unit tests; README | claude | gate green, 58 tests | TODO human: what you changed or checked | tests/unit/ (the two fix tests failed before the fix) |
| 2026-12-13 | rc-20261213-110945 | Lane is derived from the two addresses after every name goes through one normalise functio | claude | green in 4 round(s), review pass | Phát hiện Finder tạo .DS_Store làm gate chặn sai và yêu cầu sửa. Khi agent báo test RC-9 mâu thuẫn với luật AC-06, đã chọn sửa test bằng địa chỉ thật từ mapping.csv thay vì bỏ ngày merger. Đọc 6 lỗi review, quyết định chạy thêm 1 round và đồng ý bỏ 2 lỗi brief đã trả lời. Khi gate báo đỏ giả do harness, chọn sửa harness thay vì reset code. | gate green |
| 2026-12-13 | rc-20261213-110945 | Lane is derived from the two addresses after every name goes through one normalise functio | claude | review failed | (same change, see the row above) | 8 issue(s) (docs/ai-evidence/rc-20261213-110945) |

## Mistakes the AI made and how we caught them

Keep at least one; the brief asks for it. Name the gate or test that caught it.

| # | What the AI did | Caught by | Fix | Commit |
| --- | --- | --- | --- | --- |
| 1 | spec-test agent wrote RC-rc-20261213-110945-9 expecting SAME_REGION/CROSS_REGION on the merger date for invented addresses (district "D1"), which AC-06 rejects as UNKNOWN_WARD | `make gate`: RC-9 was the only red test after coder round 1; the coder stopped and named it instead of working around it | human chose option A: merger-date half uses real mapping.csv rows of two provinces (test(red) commit) | af78b1f |
| 2 | coder round 1: a null/non-string province crashed the whole run; pickup-day search rescanned full days (quadratic); three separate date mechanisms (R4); price() did vehicle and dispatch inline; SAME_REGION when both regions missing; mapping.csv split on commas | fresh `reviewer` agent, 8 issues ([first review](ai-evidence/rc-20261213-110945/review-1-failed.json), [second](ai-evidence/rc-20261213-110945/review-2-passed.json)); human kept 6, skipped 2 the brief answers | coder round 3; second fresh review passed with no issues; perf 1M orders about 2.9 s | 3db9aa4 |
| 3 | harness (written with AI): `.githooks/commit-msg` read `.git/COMMIT_EDITMSG` after `cd` into the team folder, so every `test(red)` commit was refused when the folder is a subfolder of the repo | `wf.sh red` refused the red commit ("gate is RED - commit refused") | read the message before `cd`; selftest case with the team folder in a subfolder | 9993bdc |
| 4 | harness (written with AI): `wf.sh review` wrote a "review failed" row to docs/ai-log.md mid-change, and the next coder round failed R5 protected for a file the coder never touched | `wf.sh round`: `FAIL protected` (R5 coder may not change docs/ai-log.md); the gate without that row was green | rows wait in `.ai-runs/<id>/ai-log-rows.md`, record/fail move them in; selftest case | f5fc3fe |
| 5 | road map build (tools/roads): took OSRM distances as they came, so Hà Nội to Hồ Chí Minh ran through Laos and Cambodia (1,505 km); its own test bound of 1,500 km let it through | the assistant's sanity check against Highway 1, then a printout of the route geometry; the green test had not caught it | tighter bound as a failing test, then keep only roads whose route stays inside the border | 3c009c1 |
| 6 | address reader: the first prompt asked for 20 candidates, a number that is also a value in capacity.json | `make gate`: R1 literal guard | 24 candidates | `feat(creative): messy address` |
| 7 | address reader rules: "Hội An, Đà Nẵng" was read as an old district instead of the new ward, so two worked examples written messy still failed | red test "written messy gets the same quote as the clean order" (order-0019, order-0021) | a name that is both a district and a new ward, with no other ward, is the new ward | `feat(recheck): engine.check()` |
| 8 | the user asked whether the LLM really reasons or only picks from the candidates we give it; the first eval could not tell | human review of the design | `make eval-address` runs each model as pure / enum / full and splits "answer shown" from "answer hidden" | `feat(creative): messy address` |
