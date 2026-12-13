---
name: status
description: Show where the CC4 project stands - gate, AC progress, worked examples, open changes, ai-log gaps - and the one next step. Use when the user asks for status, progress, or what to do next.
---

# Status

1. `make -s gate > .gate/session-start.log 2>&1; node scripts/status.mjs`
2. Tell the user, in at most four lines: gate colour, ACs done out of 10, worked examples passing, and the `NEXT STEP` line in your own words.
3. Offer the matching skill (`/setup`, `/next-ac`, `/rule-change`, `/gate-triage`, `/ai-log`, `/rehearse`). Do not start it without a yes.
