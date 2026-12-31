#!/usr/bin/env bash
set -euo pipefail
# Runs the whole vitest suite in one of SANDSWORN_VITEST_SLOTS (default 2) machine-wide slots,
# with the CPUs split between the slots. CI keeps vitest's own worker count.
cd "$(dirname "${BASH_SOURCE[0]}")/.."
if [[ -n "${CI:-}" ]]; then
  exec pnpm exec vitest run "$@"
fi
slots="${SANDSWORN_VITEST_SLOTS:-2}"
workers=1
[[ ! "$slots" =~ ^[1-9][0-9]*$ ]] || workers=$(($(nproc) / slots))
exec ./scripts/slot.sh vitest "$slots" pnpm exec vitest run --maxWorkers="$((workers > 0 ? workers : 1))" "$@"
