#!/usr/bin/env bash
# Rehearsal timer for the live rule change. Used by the /rehearse skill.
#   rehearse.sh start "<label>"   new branch rehearsal/<ts>, clock starts
#   rehearse.sh end               clock stops, result appended to .ai-runs/rehearsals.md, back to the original branch
set -euo pipefail
cd "$(dirname "$0")/.."
s=.claude/state; mkdir -p "$s" .ai-runs
now() { node -p 'Math.round(performance.timeOrigin + performance.now())'; }
case "${1:-}" in
  start)
    [ -z "$(git status --porcelain -- .)" ] || { echo "working tree not clean"; exit 1; }
    git rev-parse --abbrev-ref HEAD > "$s/rehearse-from"
    branch="rehearsal/$(date -u +%Y%m%d-%H%M%S)"
    git switch -q -c "$branch"
    echo "${2:-rehearsal}" > "$s/rehearse-label"; now > "$s/rehearse-start"
    echo "on $branch, clock started" ;;
  end)
    ms=$(( $(now) - $(cat "$s/rehearse-start") ))
    branch="$(git rev-parse --abbrev-ref HEAD)"
    rounds="$(cat ".ai-runs/$(ls -t .ai-runs | grep '^rc-' | head -1)/round" 2>/dev/null || echo '?')"
    [ -f .ai-runs/rehearsals.md ] || printf '| Branch | Label | Time | Coder rounds |\n| --- | --- | --- | --- |\n' > .ai-runs/rehearsals.md
    printf '| %s | %s | %dm%02ds | %s |\n' "$branch" "$(cat "$s/rehearse-label")" $((ms/60000)) $(((ms/1000)%60)) "$rounds" >> .ai-runs/rehearsals.md
    git stash -q -u 2>/dev/null || true
    git switch -q "$(cat "$s/rehearse-from")"
    echo "time $((ms/60000))m$(((ms/1000)%60))s, rounds $rounds; back on $(git rev-parse --abbrev-ref HEAD) (rehearsal kept on $branch)"
    tail -5 .ai-runs/rehearsals.md ;;
  *) echo "usage: $0 start <label> | end"; exit 64 ;;
esac
