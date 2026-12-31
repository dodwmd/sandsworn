#!/usr/bin/env bash
set -euo pipefail
# A run with no file filter (only flags, or nothing) is the whole suite and takes a vitest slot.
cd "$(dirname "${BASH_SOURCE[0]}")/.."
for arg in "$@"; do
  [[ "$arg" == -* ]] || exec pnpm exec vitest run "$@"
done
exec ./scripts/vitest-slot.sh "$@"
