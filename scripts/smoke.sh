#!/usr/bin/env bash
set -euo pipefail
# One smoke runs at a time on a machine (SANDSWORN_SMOKE_SLOTS, default 1), and no process it
# starts outlives it (scripts/run-marked.sh). It serves dist when dist.source-hash matches the current
# sources; otherwise it builds, except in CI, where the build job's dist must be downloaded first.
cd "$(dirname "${BASH_SOURCE[0]}")/.."
max_tmpdir=51
tmp="${TMPDIR:-/tmp}"
if ((${#tmp} > max_tmpdir)); then
  echo "smoke: TMPDIR '$tmp' is ${#tmp} characters; Chromium needs TMPDIR to be at most $max_tmpdir" >&2
  exit 2
fi
dist_is_fresh() {
  [[ -f dist/index.html && -f dist.source-hash && "$(<dist.source-hash)" == "$(./scripts/source-hash.sh)" ]]
}
if ! dist_is_fresh; then
  if [[ -n "${CI:-}" ]]; then
    echo "smoke: dist is missing or does not match the sources; CI must download the build job's dist" >&2
    exit 1
  fi
  ./scripts/build.sh
fi
exec ./scripts/run-marked.sh ./scripts/slot.sh smoke "${SANDSWORN_SMOKE_SLOTS:-1}" \
  node --experimental-strip-types tests/smoke/smoke.ts
