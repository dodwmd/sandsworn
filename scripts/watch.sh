#!/usr/bin/env bash
set -euo pipefail
# Vitest watch mode on the tests affected by changes since the merge-base with origin/main.
# It is long-lived, so it holds no vitest slot (that would block full runs for hours); it uses
# the CPU share one slot would get.
cd "$(dirname "${BASH_SOURCE[0]}")/.."
slots="${SANDSWORN_VITEST_SLOTS:-2}"
workers=1
[[ ! "$slots" =~ ^[1-9][0-9]*$ ]] || workers=$(($(nproc) / slots))
exec pnpm exec vitest --changed "$(git merge-base origin/main HEAD)" --passWithNoTests \
  --maxWorkers="$((workers > 0 ? workers : 1))" "$@"
