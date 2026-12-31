#!/usr/bin/env bash
set -euo pipefail
# Usage: slot.sh <name> <slots> <command...>
# Runs the command while holding one of <slots> machine-wide slots called <name>, so runs from
# parallel worktrees queue instead of overloading the host. The command does not inherit the lock,
# so a process it leaves behind cannot hold the slot. A run waits at most SANDSWORN_SLOT_WAIT_S
# seconds (default 3600) and then fails with exit 75. CI runs the command directly.
name="$1"
slots="$2"
shift 2
if [[ ! "$slots" =~ ^[1-9][0-9]*$ ]]; then
  echo "$name: the slot count must be a whole number of at least 1, got '$slots'" >&2
  exit 2
fi
[[ -z "${CI:-}" ]] || exec "$@"
dir="${XDG_RUNTIME_DIR:-/tmp}/sandsworn-slots"
mkdir -p "$dir"
limit="${SANDSWORN_SLOT_WAIT_S:-3600}"
started=$SECONDS
announced=0
while true; do
  for ((i = 1; i <= slots; i++)); do
    exec {lock}<>"$dir/$name.$i"
    if flock -n "$lock"; then
      printf 'pid %s in %s since %(%H:%M:%S)T\n' "$$" "$PWD" -1 >"$dir/$name.$i"
      "$@" {lock}>&-
      exit
    fi
    exec {lock}>&-
  done
  if ((SECONDS - started >= limit)); then
    echo "$name: no slot came free in $limit s (SANDSWORN_SLOT_WAIT_S); giving up" >&2
    exit 75
  fi
  if ((announced == 0)); then
    echo "$name: all $slots slots are busy; waiting up to $limit s (SANDSWORN_SLOT_WAIT_S). Holders:" >&2
    cat "$dir/$name".* >&2 2>/dev/null || true
    announced=1
  fi
  sleep 1
done
