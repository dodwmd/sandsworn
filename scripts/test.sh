#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
if (($# == 0)); then
  exec ./scripts/vitest-slot.sh
fi
pnpm exec vitest run "$@"
