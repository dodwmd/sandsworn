#!/usr/bin/env bash
set -euo pipefail
# Usage: run-marked.sh <command...>
# Runs the command with a SANDSWORN_RUN_MARK value in its environment only, so everything it starts
# inherits the mark and this script does not. On exit the script stops whatever still carries the
# mark: at once after a normal exit, or after up to SANDSWORN_RUN_GRACE_S (default 15) seconds when
# it was interrupted. It then removes the ssw-XXXXXX browser profiles named by stopped processes
# (see remove-profiles.sh).
mark="$$.$(date +%s%N)"
grace_seconds=0
marked_pids() {
  grep -lzx "SANDSWORN_RUN_MARK=$mark" /proc/[0-9]*/environ 2>/dev/null | cut -d/ -f3 || true
}
profiles_of() {
  local pid
  for pid in "$@"; do
    tr '\0' '\n' <"/proc/$pid/cmdline" 2>/dev/null || true
  done | sed -n 's/^--user-data-dir=\(\/.*\/ssw-[A-Za-z0-9]\{6\}\)$/\1/p' | sort -u
}
stop_marked() {
  local pids profiles count
  mapfile -t pids < <(marked_pids)
  count=${#pids[@]}
  ((count > 0)) || return 0
  mapfile -t profiles < <(profiles_of "${pids[@]}")
  kill -TERM "${pids[@]}" 2>/dev/null || true
  for ((tenths = 0; tenths < grace_seconds * 10; tenths++)); do
    mapfile -t pids < <(marked_pids)
    ((${#pids[@]} > 0)) || break
    sleep 0.1
  done
  mapfile -t pids < <(marked_pids)
  ((${#pids[@]} == 0)) || kill -KILL "${pids[@]}" 2>/dev/null || true
  ((${#profiles[@]} == 0)) || "$(dirname "${BASH_SOURCE[0]}")/remove-profiles.sh" "${profiles[@]}"
  echo "run-marked: stopped $count processes left by $1" >&2
}
trap 'stop_marked "$1"' EXIT
trap 'grace_seconds=${SANDSWORN_RUN_GRACE_S:-15}; exit 130' INT
trap 'grace_seconds=${SANDSWORN_RUN_GRACE_S:-15}; exit 143' TERM
SANDSWORN_RUN_MARK="$mark" "$@" &
wait $!
