#!/usr/bin/env bash
# Messy address -> structured input (creative bonus). Separate from run.sh: the quote engine never waits for an LLM.
# Usage: ./address.sh [data_dir] [--orders] [--model qwen2.5:7b] [--no-llm] < in > out
#   ./address.sh ../data --orders < messy-orders.jsonl | ./run.sh ../data
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
if [ ! -f "$here/dist/address/cli.js" ] || [ -n "$(find "$here/src" -newer "$here/dist/address/cli.js" -name '*.ts' 2>/dev/null | head -1)" ]; then
  (cd "$here" && npx tsc -p tsconfig.build.json) >&2
fi
exec node "$here/dist/address/cli.js" "$@"
