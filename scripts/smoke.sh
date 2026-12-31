#!/usr/bin/env bash
set -euo pipefail
# Chromium needs TMPDIR (default /tmp) to be at most 51 characters long.
# One smoke runs at a time on a machine (SANDSWORN_SMOKE_SLOTS, default 1). On exit the script stops
# every process that carries this run's marker, so no browser outlives the run.
cd "$(dirname "${BASH_SOURCE[0]}")/.."
./scripts/build.sh
export SANDSWORN_SMOKE_RUN="$$.$(date +%s%N)"
run_pids() {
  grep -lzx "SANDSWORN_SMOKE_RUN=$SANDSWORN_SMOKE_RUN" /proc/[0-9]*/environ 2>/dev/null | cut -d/ -f3 || true
}
stop_run() {
  local pids
  mapfile -t pids < <(run_pids)
  ((${#pids[@]} > 0)) || return 0
  kill -TERM "${pids[@]}" 2>/dev/null || true
  for _ in {1..60}; do
    mapfile -t pids < <(run_pids)
    ((${#pids[@]} > 0)) || return 0
    sleep 0.1
  done
  kill -KILL "${pids[@]}" 2>/dev/null || true
  echo "smoke: killed ${#pids[@]} processes left by this run" >&2
}
trap stop_run EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
./scripts/slot.sh smoke "${SANDSWORN_SMOKE_SLOTS:-1}" node --experimental-strip-types tests/smoke/smoke.ts &
wait $!
