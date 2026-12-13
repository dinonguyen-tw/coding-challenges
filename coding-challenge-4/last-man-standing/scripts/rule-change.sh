#!/usr/bin/env bash
# Headless version of the /rule-change skill (CI, other agents, or when you want no chat).
# Same steps, same scripts/wf.sh; the roles run as fresh sessions through scripts/agent.sh.
#
#   scripts/rule-change.sh [-y] [--dry-run] "change text"      or      -f request.txt
#
# Exit: 0 done, 1 human needed, 2 review failed.
set -uo pipefail
cd "$(dirname "$0")/.."

yes=0; dry=0; req=""
while [ $# -gt 0 ]; do
  case "$1" in
    -y) yes=1 ;;
    --dry-run) dry=1 ;;
    -f) shift; req="$(cat "$1")" ;;
    *) req="$1" ;;
  esac
  shift
done
[ -n "$req" ] || { echo "usage: $0 [-y] [--dry-run] \"change text\" | -f file"; exit 64; }
export AGENT_NAME="$( [ -n "${AGENT_CMD:-}" ] && basename "${AGENT_CMD%% *}" || echo claude )"
say() { echo "[rule-change] $*"; }

if [ $dry = 1 ]; then
  say "DRY RUN. Request: $req"
  say "agent: ${AGENT_CMD:-claude -p --agent <role>} | max coder rounds: ${MAX_ROUNDS:-3}"
  say "0 normalize  -> agent normalize, wf.sh save-request (confirm: $([ $yes = 1 ] && echo no || echo yes))"
  say "1 spec-test  -> agent spec-test, wf.sh red (static gate green, tests red, commit test(red))"
  say "2 coder      -> agent coder + wf.sh round, until green; early stop on repeated failure; wf.sh fail resets"
  say "3 perf       -> inside wf.sh round $( { [ -e "${LOAD_DIR:-../load}/orders-1m.jsonl.gz" ] || [ -e "${LOAD_DIR:-../load}/orders-1m.jsonl" ]; } && echo '(load file found)' || echo '(skipped: no load file)')"
  say "4 reviewer   -> agent reviewer, wf.sh review"
  say "5 record     -> wf.sh record (changelog, ai-log, commit feat)"
  git rev-parse --git-dir >/dev/null 2>&1 && say "git: OK, HEAD $(git rev-parse --short HEAD), dirty files: $(git status --porcelain -- . | wc -l)" || say "git: NOT a repository (required for a real run)"
  say "current gate:"; make -s gate 2>&1 | sed 's/^/    /'
  exit 0
fi

wf=scripts/wf.sh
id="$($wf start "$req")" || { echo "$id"; exit 1; }
run=".ai-runs/$id"
say "$id started"

scripts/agent.sh normalize "$($wf task normalize)" "$run/normalize.log" || { say "normalize agent failed"; exit 1; }
$wf save-request "$run/normalize.log" | sed 's/^/    /'
[ -s "$run/request.json" ] || { say "no usable request"; exit 1; }
if [ $yes = 0 ]; then read -r -p "Proceed with this reading? [y/N] " ok; [ "$ok" = y ] || { $wf role main; say "stopped by human"; exit 1; }; fi

scripts/agent.sh spec-test "$($wf task spec-test)" "$run/spec-test.log" || { say "spec-test agent failed"; exit 1; }
$wf red || { say "HUMAN NEEDED after spec-test"; exit 1; }

while :; do
  scripts/agent.sh coder "$($wf task coder)" "$run/coder.log" || say "coder agent exited non-zero"
  $wf round; rc=$?
  [ $rc = 0 ] && break
  [ $rc = 1 ] && continue
  $wf fail; exit 1
done

scripts/agent.sh reviewer "$($wf task reviewer)" "$run/review.log" || true
$wf review "$run/review.log" || exit 2
$wf record
