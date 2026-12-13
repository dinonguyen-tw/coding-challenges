---
name: next-ac
description: Build the next unfinished acceptance criterion of CC4, in the order of spec/ac.yaml build_order, through the rule-change workflow. Use when the user says continue, next, build the engine, or picks an AC.
argument-hint: "[AC-0x]"
---

# Build the next AC

1. Run `make -s gate > /dev/null; node scripts/status.mjs`. Read the `ACs:` and `NEXT STEP:` lines.
2. Pick the AC: the one in `$ARGUMENTS` if given, else the first of `build_order` in `spec/ac.yaml` that is not done.
3. Build the request text from the repo, not from memory:
   - the AC id and title from `spec/ac.yaml`,
   - its section of `docs/rules.md` (copy the rule lines),
   - its existing test IDs from `spec/ac.yaml`,
   - "Add unit tests for this AC in tests/rc/<change id>.test.ts that pin each rule line; the listed tests must pass at the end."
4. Tell the user in one line which AC you will build and why it is next. Wait for a yes.
5. Run the `rule-change` skill with that request.
6. When it is done, run `node scripts/status.mjs` again and give the new `ACs:` line.

One AC per run. Do not start the next one without the user.
