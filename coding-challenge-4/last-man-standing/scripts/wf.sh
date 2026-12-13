#!/usr/bin/env bash
# Deterministic steps of a rule change. Called by the /rule-change skill.
# The agent does the thinking; this script does every check, commit and reset, so no agent can skip one.
#
#   wf.sh start "<request text>"   clean-tree check, new change id, base = last green commit  -> prints id
#   wf.sh task <role>              writes the task file for that role                         -> prints its path
#   wf.sh save-request <file>      takes the normalize agent's JSON -> request.json
#   wf.sh red                      static gate green + tests red -> commit "test(red): ..."
#   wf.sh round                    gate (+ perf) after a coder round. exit 0 green | 1 red, go again | 3 same failure | 4 out of rounds
#   wf.sh fail                     save work to rc-failed/<id>, reset to base, ask for a human
#   wf.sh review <file>            takes the reviewer's JSON. exit 0 pass | 2 fail
#   wf.sh record                   changelog + ai-log rows, commit "feat(<id>): ..."
#   wf.sh role <role>              sets the role the hooks enforce (main, human, normalize, spec-test, coder, reviewer)
set -uo pipefail
cd "$(dirname "$0")/.."
state=.claude/state
mkdir -p "$state"
cmd="${1:-}"; shift || true
max_rounds="${MAX_ROUNDS:-3}"

current() { cat "$state/current" 2>/dev/null || { echo "no change in progress (run: wf.sh start)" >&2; exit 1; }; }
run_dir() { echo ".ai-runs/$(current)"; }
meta() { cat "$(run_dir)/$1" 2>/dev/null; }
setmeta() { echo "$2" > "$(run_dir)/$1"; }
set_role() { echo "$1" > "$state/role"; }
rule() { node -e 'try{process.stdout.write(require(process.argv[1]).rule.replace(/\|/g,"/").slice(0,90))}catch{process.stdout.write("?")}' "$PWD/$(run_dir)/request.json"; }
summary() { grep -E '^(FAIL|  FAIL|  R[0-9]|  tests:)' | head -20; }
log_row() { node scripts/append-row.mjs docs/ai-log.md 7 "$(date -u +%Y-%m-%d)" "$(current)" "$(rule)" "${AGENT_NAME:-claude}" "$1" "TODO human: what you changed or checked" "$2 (.ai-runs/$(current))"; }
# Mid-change rows (review failed) wait in .ai-runs/<id>/ so docs/ai-log.md never changes during coder rounds
# (the protected-paths check would blame the coder). record and fail move them into docs/ai-log.md.
pend_row() {
  local f; f="$(run_dir)/ai-log-rows.md"
  [ -f "$f" ] || printf '| Date | Change | Rule | Agent | Outcome | Human | Evidence |\n| --- | --- | --- | --- | --- | --- | --- |\n' > "$f"
  node scripts/append-row.mjs "$f" 7 "$(date -u +%Y-%m-%d)" "$(current)" "$(rule)" "${AGENT_NAME:-claude}" "$1" "TODO human: what you changed or checked" "$2 (.ai-runs/$(current))"
}
flush_rows() {
  local f; f="$(run_dir)/ai-log-rows.md"; [ -f "$f" ] || return 0
  node -e 'const fs=require("fs"),[p,d]=process.argv.slice(1),sep="|"+" --- |".repeat(7);
    const rows=(t)=>{const l=t.split("\n"),i=l.findIndex((x)=>x.trim()===sep);return {l,i};};
    const P=rows(fs.readFileSync(p,"utf8")),D=rows(fs.readFileSync(d,"utf8"));
    if(D.i<0){console.error("no 7-column table in "+d);process.exit(1);}
    D.l.splice(D.i+1,0,...P.l.slice(P.i+1).filter((x)=>x.trim()));fs.writeFileSync(d,D.l.join("\n"));' "$f" docs/ai-log.md && rm -f "$f"
}
has_load() { [ -e "${LOAD_DIR:-../load}/orders-1m.jsonl.gz" ] || [ -e "${LOAD_DIR:-../load}/orders-1m.jsonl" ]; }

case "$cmd" in
  start)
    req="${1:?request text}"
    git rev-parse --git-dir >/dev/null 2>&1 || { echo "needs a git repository"; exit 1; }
    [ -z "$(git status --porcelain -- .)" ] || { echo "working tree not clean - commit or stash first"; exit 1; }
    id="rc-$(date -u +%Y%m%d-%H%M%S)"
    mkdir -p ".ai-runs/$id"
    echo "$id" > "$state/current"
    rm -f "$state/human-needed"
    echo "$req" > ".ai-runs/$id/request.txt"
    git rev-parse HEAD > ".ai-runs/$id/base"
    echo 0 > ".ai-runs/$id/round"
    set_role normalize
    echo "$id"
    ;;
  task)
    role="${1:?role}"; d="$(run_dir)"; id="$(current)"
    case "$role" in
      normalize) f="$d/task-normalize.md"; printf 'Change request:\n\n%s\n' "$(cat "$d/request.txt")" > "$f" ;;
      spec-test) f="$d/task-spec-test.md"
        { echo "Change id: $id"; echo "Put new tests in tests/rc/$id.test.ts"; echo; echo "Normalized request:"; cat "$d/request.json"; } > "$f" ;;
      coder) n=$(( $(meta round) + 1 )); f="$d/task-coder-$n.md"
        { echo "Change id: $id (round $n of $max_rounds)"; echo; echo "Normalized request:"; cat "$d/request.json"; echo;
          echo "Last gate output (filtered):"; cat "$d/gate-last.txt" 2>/dev/null || make -s gate 2>&1 | summary; } > "$f" ;;
      reviewer) f="$d/task-reviewer.md"
        git diff "$(meta base)" -- . ':!spec/changes' > "$d/diff.patch"
        { echo "Change id: $id. Base: $(meta base)"; echo; echo "Normalized request:"; cat "$d/request.json"; echo; echo "Diff:"; cat "$d/diff.patch"; } > "$f" ;;
      *) echo "unknown role $role"; exit 1 ;;
    esac
    set_role "$role"
    echo "$f"
    ;;
  save-request)
    d="$(run_dir)"
    node scripts/extract-json.mjs "${1:?file with the normalize output}" rule affected_acs > "$d/request.json" || { echo "no usable JSON (needs keys rule, affected_acs)"; exit 1; }
    mkdir -p spec/changes && cp "$d/request.json" "spec/changes/$(current).json"
    cat "$d/request.json"
    ;;
  red)
    d="$(run_dir)"
    if ! out="$(AGENT_ROLE=spec-test GATE_BASE="$(meta base)" make -s gate-static 2>&1)"; then
      echo "spec-test step broke the static gate:"; echo "$out" | summary; exit 1; fi
    if make -s gate >/dev/null 2>&1; then echo "no failing test was written - nothing to implement, or the tests are wrong"; exit 1; fi
    git add -A -- tests spec docs/rules.md
    git commit -q -m "test(red): $(current) $(rule)" || { echo "red commit refused by hook"; exit 1; }
    git rev-parse HEAD > "$d/red"
    make -s gate 2>&1 | summary > "$d/gate-last.txt"
    set_role coder
    echo "red commit $(git rev-parse --short HEAD)"; cat "$d/gate-last.txt"
    ;;
  round)
    d="$(run_dir)"; n=$(( $(meta round) + 1 )); setmeta round "$n"
    out="$(AGENT_ROLE=coder GATE_BASE="$(meta red)" make -s gate 2>&1)"
    if echo "$out" | grep -q "GATE: GREEN" && has_load; then
      perf="$(make -s perf 2>&1)" || out="FAIL perf
  $(echo "$perf" | tail -2 | tr '\n' ' ')"
    fi
    echo "$out" | summary > "$d/gate-last.txt"
    if echo "$out" | grep -q "GATE: GREEN" && ! echo "$out" | grep -q "^FAIL perf"; then echo "round $n: GREEN"; exit 0; fi
    echo "round $n: RED"; sed 's/^/  /' "$d/gate-last.txt"
    sig="$(cksum < "$d/gate-last.txt" | cut -d' ' -f1)"
    if [ "$sig" = "$(meta sig)" ]; then echo "same failure twice - early stop"; exit 3; fi
    setmeta sig "$sig"
    [ "$n" -ge "$max_rounds" ] && { echo "out of rounds ($max_rounds)"; exit 4; }
    exit 1
    ;;
  fail)
    id="$(current)"; branch="rc-failed/$id"; base="$(meta base)"
    git checkout -q -b "$branch" && git add -A -- . && git commit -q --no-verify -m "wip($id): could not get green in $(meta round) rounds" && git checkout -q -
    git reset -q --hard "$base"
    flush_rows
    log_row "FAILED after $(meta round) rounds" "work kept on $branch"
    touch "$state/human-needed"; set_role main
    echo "HUMAN NEEDED: work saved on $branch, tree reset to last green $(git rev-parse --short "$base")"
    ;;
  review)
    d="$(run_dir)"
    node scripts/extract-json.mjs "${1:?file with the reviewer output}" pass issues > "$d/review.json" || { echo "reviewer gave no JSON with pass, issues"; exit 2; }
    set_role main
    if [ "$(node -p "require('./$d/review.json').pass")" = true ]; then echo "review: pass"; exit 0; fi
    echo "REVIEW FAILED:"; sed 's/^/  /' "$d/review.json"
    pend_row "review failed" "$(node -p "require('./$d/review.json').issues.length") issue(s)"
    touch "$state/human-needed"
    exit 2
    ;;
  record)
    d="$(run_dir)"; id="$(current)"
    tests="$(grep -rohE '\[RC-[A-Za-z0-9-]+\]' tests 2>/dev/null | grep -F "$id" | sort -u | tr -d '[]' | paste -sd, -)"
    acs="$(node -p "require('./$d/request.json').affected_acs.join(', ')")"
    eff="$(node -p "require('./$d/request.json').effective_from ?? 'all dates'")"
    node scripts/append-row.mjs spec/CHANGELOG.md 6 "$id" "$eff" "$(rule)" "$acs" "${tests:-see spec/ac.yaml}" "$(git rev-parse --short "$(meta red)") → (this commit)"
    flush_rows
    log_row "green in $(meta round) round(s), review pass" "gate green"
    git add -A -- .
    AGENT_ROLE=human git commit -q -m "feat($id): $(rule)" || { echo "final commit refused by gate"; exit 1; }
    rm -f "$state/current"; set_role main
    echo "DONE: $(git log --oneline -2 | tr '\n' ' ')"
    ;;
  role) set_role "${1:?role}"; echo "role: $1" ;;
  *) sed -n '2,15p' "$0"; exit 64 ;;
esac
