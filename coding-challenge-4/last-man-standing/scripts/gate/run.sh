#!/usr/bin/env bash
# The gate. Same script for humans, git hooks, CI and agent hooks.
# GATE_MODE=full (default) | static (no tests; used for red commits and the spec-test role)
# GATE_BASE=<ref> files changed since this ref are checked against AGENT_ROLE (scripts/gate/paths.sh)
# Output: one line per step, filtered. Raw logs in .gate/ (agents may not read them).
set -uo pipefail
cd "$(dirname "$0")/../.."
mode="${GATE_MODE:-full}"
data="${DATA_DIR:-$( [ -d data ] && echo data || echo ../data )}"
export EXAMPLES="${EXAMPLES:-$( [ -f examples/worked-examples.json ] && echo examples/worked-examples.json || echo ../examples/worked-examples.json )}"
export DATA_DIR="$data"
mkdir -p .gate
red=0
step() { # step <name> <cmd...>
  local name="$1"; shift
  if out="$("$@" 2>&1)"; then echo "PASS $name"; else
    echo "FAIL $name"; echo "$out" | grep -v '^\s*$' | head -20 | sed 's/^/  /'; red=1; fi
  echo "$out" > ".gate/$name.log"
}
step lint        npx --no-install eslint src tests scripts
step typecheck   npx --no-install tsc -p tsconfig.json --noEmit
step literals    node scripts/gate/guard-literals.mjs src "$data"
step protected   scripts/gate/check-protected.sh
step ac-coverage node scripts/gate/ac-coverage.mjs
if [ "$mode" = full ]; then
  npx --no-install vitest run --reporter=json --outputFile=.gate/vitest.json > .gate/vitest.log 2>&1
  if [ -f .gate/vitest.json ]; then
    if out="$(node scripts/gate/filter-results.mjs .gate/vitest.json)"; then echo "PASS tests ($(echo "$out" | tail -1))"; else echo "FAIL tests"; echo "$out" | sed 's/^/  /'; red=1; fi
  else echo "FAIL tests (runner crashed, see make test-visible)"; red=1; fi
fi
[ $red = 0 ] && echo "GATE: GREEN" || echo "GATE: RED"
exit $red
