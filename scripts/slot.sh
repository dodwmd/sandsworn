#!/usr/bin/env bash
set -euo pipefail
# Usage: slot.sh <name> <slots> <command...>
# Runs the command while holding one of <slots> machine-wide slots called <name>, so runs from
# parallel worktrees queue instead of overloading the host. The command does not inherit the lock,
# so a process it leaves behind cannot hold the slot. CI runs the command directly.
name="$1"
slots="$2"
shift 2
[[ -z "${CI:-}" ]] || exec "$@"
dir="${XDG_RUNTIME_DIR:-/tmp}/sandsworn-slots"
mkdir -p "$dir"
announced=0
while true; do
  for ((i = 1; i <= slots; i++)); do
    exec {lock}>"$dir/$name.$i"
    if flock -n "$lock"; then
      "$@" {lock}>&-
      exit
    fi
    exec {lock}>&-
  done
  if ((announced == 0)); then
    echo "$name: all $slots slots are busy with runs from other worktrees; waiting" >&2
    announced=1
  fi
  sleep 1
done
