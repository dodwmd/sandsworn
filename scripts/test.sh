#!/usr/bin/env bash
set -euo pipefail
# A run is focused, and runs at once, only when it names test files: there is at least one
# positional argument (not an option and not an option's value), and every one matches *.test.ts*.
# Any other run (no arguments, only options, a directory, ".", a missing path) takes a vitest slot.
# Arguments are counted by kind, not by how much they run: ".test.ts" or a glob of every test file
# still runs without a slot.
cd "$(dirname "${BASH_SOURCE[0]}")/.."
takes_value='^(-t|--testNamePattern|--project|--reporter|-p|-c|--config|-r|--root|--dir|--shard|--pool|--environment|--outputFile|--exclude|--maxWorkers|--testTimeout|--retry|--bail)$'
named=0
other=0
skip=0
for arg in "$@"; do
  if ((skip)); then
    skip=0
  elif [[ "$arg" =~ $takes_value ]]; then
    skip=1
  elif [[ "$arg" == -* ]]; then
    :
  elif [[ "$arg" == *.test.ts* ]]; then
    named=$((named + 1))
  else
    other=$((other + 1))
  fi
done
if ((named > 0 && other == 0)); then
  exec pnpm exec vitest run "$@"
fi
exec ./scripts/vitest-slot.sh "$@"
