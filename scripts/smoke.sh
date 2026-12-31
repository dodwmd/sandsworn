#!/usr/bin/env bash
set -euo pipefail
# Chromium needs TMPDIR (default /tmp) to be at most 51 characters long.
# One smoke runs at a time on a machine (SANDSWORN_SMOKE_SLOTS, default 1), and no process it
# starts outlives it (scripts/run-marked.sh).
cd "$(dirname "${BASH_SOURCE[0]}")/.."
./scripts/build.sh
exec ./scripts/run-marked.sh ./scripts/slot.sh smoke "${SANDSWORN_SMOKE_SLOTS:-1}" \
  node --experimental-strip-types tests/smoke/smoke.ts
