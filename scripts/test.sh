#!/usr/bin/env bash
set -euo pipefail
# A run is focused when an argument names an existing file or directory or a *.test.ts file;
# any other run (no arguments, only flags, a -t name) is the whole suite and takes a vitest slot.
cd "$(dirname "${BASH_SOURCE[0]}")/.."
for arg in "$@"; do
  if [[ "$arg" != -* && (-e "$arg" || "$arg" == *.test.ts*) ]]; then
    exec pnpm exec vitest run "$@"
  fi
done
exec ./scripts/vitest-slot.sh "$@"
