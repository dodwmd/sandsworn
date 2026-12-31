#!/usr/bin/env bash
set -euo pipefail
# Chromium needs TMPDIR (default /tmp) to be at most 51 characters long.
# One smoke runs at a time on a machine (SANDSWORN_SMOKE_SLOTS, default 1). On exit the script stops
# every process that carries this run's marker, so no browser outlives the run.
cd "$(dirname "${BASH_SOURCE[0]}")/.."
./scripts/build.sh
export SANDSWORN_SMOKE_RUN="$$.$(date +%s%N)"
grace_seconds=0
run_pids() {
  grep -lzx "SANDSWORN_SMOKE_RUN=$SANDSWORN_SMOKE_RUN" /proc/[0-9]*/environ 2>/dev/null | cut -d/ -f3 || true
}
stop_run() {
  local pids profiles
  mapfile -t pids < <(run_pids)
  ((${#pids[@]} > 0)) || return 0
  kill -TERM "${pids[@]}" 2>/dev/null || true
  for ((tenths = 0; tenths < grace_seconds * 10; tenths++)); do
    mapfile -t pids < <(run_pids)
    ((${#pids[@]} > 0)) || return 0
    sleep 0.1
  done
  mapfile -t profiles < <(cd /proc && cat "${pids[@]/%//cmdline}" 2>/dev/null | tr '\0' '\n' |
    sed -n 's/^--user-data-dir=\(.*\/ssw-[^/]*\)$/\1/p' | sort -u)
  kill -KILL "${pids[@]}" 2>/dev/null || true
  ((${#profiles[@]} == 0)) || rm -rf -- "${profiles[@]}"
  echo "smoke: stopped ${#pids[@]} processes left by this run" >&2
}
trap stop_run EXIT
trap 'grace_seconds=15; exit 130' INT
trap 'grace_seconds=15; exit 143' TERM
./scripts/slot.sh smoke "${SANDSWORN_SMOKE_SLOTS:-1}" node --experimental-strip-types tests/smoke/smoke.ts &
wait $!
