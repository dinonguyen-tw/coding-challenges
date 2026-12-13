#!/usr/bin/env bash
# Proves the harness itself works, on the stub engine. Does not need an agent CLI (uses scripts/mock-agent.sh).
set -uo pipefail
cd "$(dirname "$0")/.."
here="$PWD"
DATA_DIR="$(cd "${DATA_DIR:-$( [ -d data ] && echo data || echo ../data )}" && pwd)"; export DATA_DIR
pass=0; fail=0
ok()  { echo "  ok   $*"; pass=$((pass + 1)); }
bad() { echo "  FAIL $*"; fail=$((fail + 1)); }
check() { local name="$1"; shift; if "$@" >/dev/null 2>&1; then ok "$name"; else bad "$name"; fi; }

echo "1. gate on the stub"
out="$(make -s gate 2>&1)"; code=$?
[ $code -ne 0 ] && echo "$out" | grep -q "GATE: RED" && ok "gate is RED on the stub" || bad "gate should be RED on the stub"
for s in lint typecheck literals protected ac-coverage; do echo "$out" | grep -q "^PASS $s" && ok "static step $s passes" || bad "static step $s"; done
echo "$out" | grep -qE "^  FAIL AC-[0-9]+: [0-9]+ test\(s\)\. e\.g\. \[" && ok "test failures are grouped by AC with one example" || bad "filtered format"
echo "$out" | grep -qiE "expected|toEqual|AssertionError|^\s+[-+] " && bad "gate output leaks assertion details" || ok "gate output has no expected values or diffs"
echo "$out" | grep -q "holdout" && bad "gate output names holdout files" || ok "holdout file names not shown"

echo "2. literal guard"
tmp="$(mktemp -d)"; cp -r src "$tmp/src"
printf 'export const fee = 30000;\nexport const merger = "2025-07-01";\nexport const hub = "Hồ Chí Minh";\nexport const ok = 1000;\n' > "$tmp/src/bad.ts"
g="$(node scripts/gate/guard-literals.mjs "$tmp/src" "$DATA_DIR")"
[ "$(echo "$g" | grep -c '^R[12] ')" = 3 ] && ok "catches number, date and name from data (allowlisted 1000 passes)" || { bad "literal guard"; echo "$g"; }

echo "3. Claude hooks"
hook() { AGENT_ROLE="$1" CLAUDE_PROJECT_DIR="$here" .claude/hooks/protect-paths.sh <<< "{\"tool_input\":{\"file_path\":\"$here/$2\"}}" >/dev/null 2>&1; echo $?; }
[ "$(hook coder src/x.ts)" = 0 ] && ok "coder may edit src/" || bad "coder src/"
[ "$(hook coder tests/a.test.ts)" = 2 ] && ok "coder blocked from tests/" || bad "coder tests/"
[ "$(hook coder data/fees.json)" = 2 ] && ok "coder blocked from data/" || bad "coder data/"
[ "$(hook spec-test tests/rc/a.test.ts)" = 0 ] && ok "spec-test may edit tests/" || bad "spec-test tests/"
[ "$(hook spec-test tests/holdout/a.test.ts)" = 2 ] && ok "spec-test blocked from holdout" || bad "spec-test holdout"
[ "$(hook spec-test src/engine.ts)" = 2 ] && ok "spec-test blocked from src/" || bad "spec-test src/"
[ "$(hook main docs/ai-log.md)" = 0 ] && ok "main session may edit docs/" || bad "main docs/"
[ "$(hook main tests/a.test.ts)" = 2 ] && ok "main session blocked from tests/" || bad "main tests/"
[ "$(hook reviewer src/engine.ts)" = 2 ] && ok "reviewer is read-only" || bad "reviewer"
r="$(CLAUDE_PROJECT_DIR="$here" .claude/hooks/role.sh '{"agent_type":"spec-test"}')"; [ "$r" = spec-test ] && ok "role taken from the subagent name in hook input" || bad "role from input ($r)"
mkdir -p .claude/state
AGENT_ROLE=coder CLAUDE_PROJECT_DIR="$here" .claude/hooks/stop-gate.sh </dev/null >/dev/null 2>&1; [ $? = 0 ] && ok "Stop hook stays quiet when no change is in progress" || bad "stop hook idle"
echo selftest > .claude/state/current
AGENT_ROLE=coder CLAUDE_PROJECT_DIR="$here" MAX_STOP_BLOCKS=99 .claude/hooks/stop-gate.sh </dev/null >/dev/null 2>&1; [ $? = 2 ] && ok "Stop hook blocks 'done' while a change is red" || bad "stop hook red"
touch .claude/state/human-needed
AGENT_ROLE=coder CLAUDE_PROJECT_DIR="$here" .claude/hooks/stop-gate.sh </dev/null >/dev/null 2>&1; [ $? = 0 ] && ok "Stop hook lets go once a human is needed" || bad "stop hook human-needed"
rm -f .claude/state/current .claude/state/human-needed; printf 0 > .gate/stop-blocks
ss="$(CLAUDE_PROJECT_DIR="$here" .claude/hooks/session-start.sh </dev/null 2>&1)"
echo "$ss" | grep -q "^NEXT STEP: " && ok "SessionStart prints status and a NEXT STEP" || { bad "session start"; echo "$ss"; }
echo "$ss" | grep -q "^ACs: AC-01" && ok "SessionStart shows AC progress" || bad "session start ACs"

echo "4. rule-change dry run"
check "dry run exits 0" scripts/rule-change.sh --dry-run "Sundays: no pickup"

echo "4b. Claude layout"
for a in normalize spec-test coder reviewer; do head -5 ".claude/agents/$a.md" | grep -q "^name: $a$" && ok "subagent $a has frontmatter" || bad "subagent $a"; done
for k in setup status next-ac rule-change gate-triage ai-log rehearse cc4-domain; do head -4 ".claude/skills/$k/SKILL.md" | grep -q "^name: $k$" && ok "skill $k has frontmatter" || bad "skill $k"; done
node -e 'JSON.parse(require("fs").readFileSync(".claude/settings.json","utf8"))' && ok "settings.json is valid JSON" || bad "settings.json"

echo "5. rule-change end to end with a mock agent (temp git repo, minimal test suite)"
sandbox() {
  local t; t="$(mktemp -d)"
  mkdir -p "$t/h"
  tar -C "$here" --exclude=./node_modules --exclude=./.gate --exclude=./.ai-runs --exclude=./dist --exclude=./.git -cf - . | tar -C "$t/h" -xf -
  cd "$t/h" || exit 1
  ln -s "$here/node_modules" node_modules
  find tests -name '*.test.ts' -delete
  printf 'import { expect, it } from "vitest";\n\nit("[SELF-ok] harness sandbox", () => {\n  expect(1).toBe(1);\n});\n' > tests/self.test.ts
  printf 'acs:\n  - id: AC-01\n    title: sandbox\n    tests: [SELF-ok]\n' > spec/ac.yaml
  echo '[]' > "$t/examples.json"
  git init -q && git config user.email selftest@example.invalid && git config user.name selftest
  git config core.hooksPath .githooks
  git add -A && git commit -q --no-verify -m "sandbox base"
  echo "$t"
}
export LOAD_DIR=/nonexistent
t="$(sandbox)"; cd "$t/h" || exit 1
out="$(EXAMPLES="$t/examples.json" AGENT_CMD=scripts/mock-agent.sh MOCK_CODER=fix scripts/rule-change.sh -y "add a flag module" 2>&1)"; code=$?
[ $code = 0 ] && ok "green path finishes" || { bad "green path (exit $code)"; echo "$out" | tail -15; }
git log --format=%s | grep -q '^test(red):' && ok "red commit recorded before code (TDD)" || bad "red commit"
git log --format=%s | grep -q '^feat(rc-' && ok "feat commit after gate + review" || bad "feat commit"
grep -q '^| rc-' spec/CHANGELOG.md && ok "changelog row written" || bad "changelog"
grep -q 'rc-.*green in 1 round' docs/ai-log.md && ok "ai-log row written" || bad "ai-log"
cd "$here" || exit 1

t="$(sandbox)"; cd "$t/h" || exit 1
base="$(git rev-parse HEAD)"
out="$(EXAMPLES="$t/examples.json" AGENT_CMD=scripts/mock-agent.sh MOCK_CODER=noop scripts/rule-change.sh -y "add a flag module" 2>&1)"; code=$?
[ $code = 1 ] && ok "failing coder stops with 'human needed'" || { bad "fail path (exit $code)"; echo "$out" | tail -15; }
echo "$out" | grep -q "same failure twice - early stop" && ok "early stop on repeated failure (before round 3)" || bad "early stop"
[ "$(git rev-parse HEAD)" = "$base" ] && ok "tree reset to last green commit" || bad "reset"
git branch --list 'rc-failed/*' | grep -q . && ok "failed work kept on rc-failed/ branch" || bad "failed branch"
cd "$here" || exit 1

t="$(sandbox)"; cd "$t/h" || exit 1
out="$(EXAMPLES="$t/examples.json" AGENT_CMD=scripts/mock-agent.sh MOCK_REVIEW=fail scripts/rule-change.sh -y "add a flag module" 2>&1)"; code=$?
[ $code = 2 ] && ok "reviewer 'pass: false' stops before the feat commit" || { bad "review fail path (exit $code)"; echo "$out" | tail -10; }
cd "$here" || exit 1

echo "6. git hooks"
t="$(sandbox)"; cd "$t/h" || exit 1
printf 'import { expect, it } from "vitest";\n\nit("[SELF-ok] x", () => {\n  expect(1).toBe(2);\n});\n' > tests/self.test.ts
git add -A
EXAMPLES="$t/examples.json" git commit -q -m "feat: sneak a red test in" >/dev/null 2>&1 && bad "red tree committed as feat" || ok "commit-msg refuses a non-red commit while tests fail"
EXAMPLES="$t/examples.json" git commit -q -m "test(red): failing on purpose" >/dev/null 2>&1 && ok "test(red) commit accepted when a test fails" || bad "red commit refused"
echo 'export const x = 1;' > src/x.ts; git add -A
EXAMPLES="$t/examples.json" git commit -q -m "test(red): try to slip code in" >/dev/null 2>&1 && bad "red commit with src/ accepted" || ok "red commit may not touch src/"
cd "$here" || exit 1

echo; echo "selftest: $pass ok, $fail failed"
[ $fail = 0 ]
