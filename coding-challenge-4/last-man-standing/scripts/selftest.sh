#!/usr/bin/env bash
# Proves the harness works on the stub engine: gate, guards, hooks, and the wf.sh workflow (agents simulated).
set -uo pipefail
cd "$(dirname "$0")/.."
here="$PWD"
DATA_DIR="$(cd "${DATA_DIR:-$( [ -d data ] && echo data || echo ../data )}" && pwd)"; export DATA_DIR
export LOAD_DIR=/nonexistent   # no perf inside the selftest
pass=0; fail=0
t() { if eval "$2" >/dev/null 2>&1; then echo "  ok   $1"; pass=$((pass + 1)); else echo "  FAIL $1"; fail=$((fail + 1)); fi; }

echo "gate on the stub"
out="$(make -s gate 2>&1)"
t "gate is RED, every static step passes" '! echo "$out" | grep -qE "^FAIL (lint|typecheck|literals|protected|ac-coverage)" && echo "$out" | grep -q "GATE: RED"'
t "failures grouped by AC, no expected values leak" 'echo "$out" | grep -q "FAIL AC-" && ! echo "$out" | grep -qiE "expected|toEqual|holdout"'
tmp="$(mktemp -d)"; cp -r src "$tmp/src"
printf 'export const a = 30000;\nexport const b = "2025-07-01";\nexport const c = "Hồ Chí Minh";\nexport const ok = 1000;\n' > "$tmp/src/bad.ts"
t "literal guard catches a fee, a date and a name from data" '[ "$(node scripts/gate/guard-literals.mjs "$tmp/src" "$DATA_DIR" | grep -c "^R[12] ")" = 3 ]'

echo "hooks"
hook() { AGENT_ROLE="$1" CLAUDE_PROJECT_DIR="$here" .claude/hooks/protect-paths.sh <<< "{\"tool_input\":{\"file_path\":\"$here/$2\"}}" >/dev/null 2>&1; echo $?; }
t "coder: src/ yes, tests/ and data/ no" '[ "$(hook coder src/x.ts)$(hook coder tests/a.test.ts)$(hook coder data/fees.json)" = 022 ]'
t "spec-test: tests/ yes, holdout and src/ no" '[ "$(hook spec-test tests/rc/a.test.ts)$(hook spec-test tests/holdout/a.test.ts)$(hook spec-test src/e.ts)" = 022 ]'
t "main: docs/ yes, tests/ no; reviewer read-only" '[ "$(hook main docs/x.md)$(hook main tests/a.test.ts)$(hook reviewer src/e.ts)" = 022 ]'
t "role read from the subagent name" '[ "$(CLAUDE_PROJECT_DIR="$here" .claude/hooks/role.sh "{\"agent_type\":\"spec-test\"}")" = spec-test ]'
ss="$(CLAUDE_PROJECT_DIR="$here" .claude/hooks/session-start.sh </dev/null 2>&1)"
t "SessionStart prints AC progress and a NEXT STEP" 'echo "$ss" | grep -q "^ACs: AC-01" && echo "$ss" | grep -q "^NEXT STEP: "'
for f in .claude/agents/*.md .claude/skills/*/SKILL.md; do t "frontmatter: $f" 'sed -n 2p "$f" | grep -q "^name: "'; done

echo "workflow (wf.sh) in a temp repo, agents simulated"
sandbox() {
  local s; s="$(mktemp -d)"; mkdir -p "$s/h"
  tar -C "$here" --exclude=./node_modules --exclude=./.gate --exclude=./.ai-runs --exclude=./.git -cf - . | tar -C "$s/h" -xf -
  cd "$s/h" || exit 1; ln -s "$here/node_modules" node_modules
  find tests -name '*.test.ts' -delete
  printf 'import { expect, it } from "vitest";\n\nit("[SELF-ok] sandbox", () => {\n  expect(1).toBe(1);\n});\n' > tests/self.test.ts
  printf 'acs:\n  - id: AC-01\n    title: sandbox\n    tests: [SELF-ok]\n' > spec/ac.yaml
  echo '[]' > "$s/ex.json"; export EXAMPLES="$s/ex.json"
  git init -q && git config user.email selftest@example.invalid && git config user.name selftest && git config core.hooksPath .githooks
  git add -A && git commit -q --no-verify -m base
}
start_change() { # simulated normalize + spec-test agents, then the real wf.sh steps
  id="$(scripts/wf.sh start "add a flag")" || return 1
  echo '{"rule":"a flag module","effective_from":null,"affected_acs":["AC-01"]}' > ".ai-runs/$id/normalize.log"
  scripts/wf.sh save-request ".ai-runs/$id/normalize.log" >/dev/null || return 1
  mkdir -p tests/rc
  printf 'import { existsSync } from "node:fs";\nimport { expect, it } from "vitest";\n\nit("[RC-%s-1] flag exists", () => {\n  expect(existsSync("src/flag.ts")).toBe(true);\n});\n' "$id" > "tests/rc/$id.test.ts"
  node -e 'const fs=require("fs"),f="spec/ac.yaml";fs.writeFileSync(f,fs.readFileSync(f,"utf8").replace("tests: [SELF-ok]","tests: [SELF-ok, RC-"+process.argv[1]+"-1]"))' "$id"
  scripts/wf.sh red >/dev/null
}
( sandbox; start_change || exit 1
  echo 'export const flag = true;' > src/flag.ts; scripts/wf.sh round >/dev/null || exit 2
  echo '{"pass": true, "issues": []}' > ".ai-runs/$id/review.log"; scripts/wf.sh review ".ai-runs/$id/review.log" >/dev/null || exit 3
  scripts/wf.sh record >/dev/null || exit 4
  subj="$(git log --format=%s)"; grep -q '^test(red):' <<< "$subj" && grep -q '^feat(rc-' <<< "$subj" && grep -q '^| rc-' spec/CHANGELOG.md || exit 5 ); rc=$?
t "green path: red commit, green round, review, record (rc=$rc)" '[ $rc = 0 ]'
( sandbox; base="$(git rev-parse HEAD)"; start_change || exit 1
  scripts/wf.sh round >/dev/null; [ $? = 1 ] || exit 2
  scripts/wf.sh round >/dev/null; [ $? = 3 ] || exit 3
  scripts/wf.sh fail >/dev/null
  [ "$(git rev-parse HEAD)" = "$base" ] && git branch --list 'rc-failed/*' | grep -q . || exit 4 ); rc=$?
t "failing coder: early stop, reset to green, work kept on rc-failed/ (rc=$rc)" '[ $rc = 0 ]'
( sandbox; printf 'import { expect, it } from "vitest";\n\nit("[SELF-ok] x", () => {\n  expect(1).toBe(2);\n});\n' > tests/self.test.ts; git add -A
  ! git commit -q -m "feat: red tree" >/dev/null 2>&1 && git commit -q -m "test(red): on purpose" >/dev/null 2>&1 || exit 1 ); rc=$?
t "commit-msg: red tree refused as feat, accepted as test(red) (rc=$rc)" '[ $rc = 0 ]'

echo; echo "selftest: $pass ok, $fail failed"
[ $fail = 0 ]
