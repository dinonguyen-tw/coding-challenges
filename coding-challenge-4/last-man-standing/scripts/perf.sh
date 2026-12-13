#!/usr/bin/env bash
# AC-09: ./run.sh load/data < load/orders-1m.jsonl must finish in < PERF_LIMIT seconds (default 60).
set -euo pipefail
cd "$(dirname "$0")/.."
load="${LOAD_DIR:-load}"
limit="${PERF_LIMIT:-60}"
input="$load/orders-1m.jsonl"
if [ ! -f "$input" ]; then
  if [ ! -f "$input.gz" ]; then echo "FAIL perf: no $input or $input.gz"; exit 1; fi
  input="${TMPDIR:-/tmp}/cc4-orders-1m.jsonl"
  if [ ! -f "$input" ]; then gunzip -c "$load/orders-1m.jsonl.gz" > "$input"; fi
fi
lines_in=$(wc -l < "$input")
start_ms=$(node -p 'Math.round(performance.timeOrigin + performance.now())')
lines_out=$(./run.sh "$load/data" < "$input" | wc -l)
end_ms=$(node -p 'Math.round(performance.timeOrigin + performance.now())')
ms=$(( end_ms - start_ms ))
echo "perf: $lines_out/$lines_in lines in ${ms} ms (limit ${limit} s)"
if [ "$lines_out" -ne "$lines_in" ]; then echo "FAIL AC-09: output line count differs"; exit 1; fi
if [ "$ms" -ge $(( limit * 1000 )) ]; then echo "FAIL AC-09: too slow"; exit 1; fi
echo "PASS AC-09"
