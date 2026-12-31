#!/usr/bin/env bash
set -euo pipefail
# A run is focused, and runs at once, only when it names test files: there is at least one
# positional argument (not an option and not an option's value), and every one is an existing
# file or a *.test.ts* pattern. Any other run (no arguments, only options, a directory, ".", a
# missing path) covers the whole suite or most of it and takes a vitest slot.
cd "$(dirname "${BASH_SOURCE[0]}")/.."
takes_value='^(-t|--testNamePattern|--project|--reporter|-c|--config|-r|--root|--dir|--shard|--pool|--environment|--outputFile|--exclude|--maxWorkers|--testTimeout|--retry|--bail)$'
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
  elif [[ -f "$arg" || "$arg" == *.test.ts* ]]; then
    named=$((named + 1))
  else
    other=$((other + 1))
  fi
done
if ((named > 0 && other == 0)); then
  exec pnpm exec vitest run "$@"
fi
exec ./scripts/vitest-slot.sh "$@"
