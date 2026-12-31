#!/usr/bin/env bash
set -euo pipefail
# Usage: clean-procs.sh [--yes] [directory]
# Lists, and with --yes stops, the current user's orphaned test processes:
# - vitest worker: a node executable whose argv[1] ends with /vitest/dist/workers/forks.js and whose
#   parent's argv[1] does not end with /vitest/vitest.mjs (the vitest main that launched it is gone);
# - smoke browser: a chromium or chrome executable with one argument exactly
#   --user-data-dir=<dir>/ssw-XXXXXX, no --type= argument, and a parent without a tests/smoke/smoke.ts
#   argument. A browser started by any other launcher therefore counts as orphaned.
# A directory limits it to processes whose working directory is under it. Each process is
# re-identified (start time and kind) right before every signal; only processes seen gone count.
stop=0
scope=""
for arg in "$@"; do
  case "$arg" in
    --yes) stop=1 ;;
    *) scope="$(realpath "$arg")" ;;
  esac
done

read_argv() {
  argv=()
  [[ -r "/proc/$1/cmdline" ]] && mapfile -d '' -t argv <"/proc/$1/cmdline" 2>/dev/null
}

exe_name() {
  local exe
  exe="$(readlink "/proc/$1/exe" 2>/dev/null)" || return 1
  echo "${exe##*/}"
}

parent_of() {
  local stat
  stat="$(<"/proc/$1/stat")" || return 1
  stat="${stat##*) }"
  read -r _ ppid _ <<<"$stat"
  echo "$ppid"
}

stat_field() {
  local stat fields
  stat="$(<"/proc/$1/stat")" || return 1
  read -r -a fields <<<"${stat##*) }"
  echo "${fields[$2]}"
}

start_time() { stat_field "$1" 19; }

worker_kind() {
  [[ "$(exe_name "$1")" == node && "${argv[1]:-}" == */vitest/dist/workers/forks.js ]] || return 1
  read_argv "$(parent_of "$1")"
  [[ "${argv[1]:-}" == */vitest/vitest.mjs ]] && return 1
  echo vitest-worker
}

browser_kind() {
  local name arg profile=""
  name="$(exe_name "$1")" || return 1
  [[ "$name" == chromium || "$name" == chrome ]] || return 1
  for arg in "${argv[@]}"; do
    [[ "$arg" != --type=* ]] || return 1
    [[ ! "$arg" =~ ^--user-data-dir=(/.*/ssw-[A-Za-z0-9]{6})$ ]] || profile="${BASH_REMATCH[1]}"
  done
  [[ -n "$profile" ]] || return 1
  read_argv "$(parent_of "$1")"
  for arg in "${argv[@]}"; do
    [[ "$arg" != *tests/smoke/smoke.ts ]] || return 1
  done
  echo "smoke-browser $profile"
}

orphan_kind() {
  read_argv "$1"
  ((${#argv[@]} > 1)) || return 1
  worker_kind "$1" || { read_argv "$1" && browser_kind "$1"; }
}

in_scope() {
  [[ -z "$scope" ]] && return 0
  local cwd
  cwd="$(readlink "/proc/$1/cwd" 2>/dev/null)" || return 1
  [[ "$cwd" == "$scope" || "$cwd" == "$scope"/* ]]
}

same_process() {
  [[ "$(start_time "$1" 2>/dev/null)" == "$2" && "$(orphan_kind "$1" 2>/dev/null)" == "$3" ]]
}

candidate() {
  local arg
  [[ "${argv[1]:-}" != */vitest/dist/workers/forks.js ]] || return 0
  for arg in "${argv[@]}"; do
    [[ "$arg" != --user-data-dir=*/ssw-* ]] || return 0
  done
  return 1
}

stop_process() {
  local pid="$1" started="$2" kind="$3" target="$1" signal
  [[ "$kind" != smoke-browser* || "$(stat_field "$pid" 2)" != "$pid" ]] || target="-$pid"
  for signal in TERM KILL; do
    same_process "$pid" "$started" "$kind" || return 0
    kill "-$signal" -- "$target" 2>/dev/null || true
    for _ in {1..50}; do
      same_process "$pid" "$started" "$kind" || return 0
      sleep 0.1
    done
  done
  return 1
}

found=0
stopped=0
left=()
for dir in /proc/[0-9]*; do
  pid="${dir#/proc/}"
  [[ -O "$dir" ]] || continue
  read_argv "$pid"
  candidate || continue
  kind="$(orphan_kind "$pid" 2>/dev/null)" || continue
  in_scope "$pid" || continue
  started="$(start_time "$pid")" || continue
  found=$((found + 1))
  printf '%s pid %s, cwd %s\n' "${kind%% *}" "$pid" "$(readlink "/proc/$pid/cwd" 2>/dev/null || echo unknown)"
  ((stop == 1)) || continue
  if stop_process "$pid" "$started" "$kind"; then
    stopped=$((stopped + 1))
    profile="${kind#smoke-browser }"
    [[ "$kind" != smoke-browser* ]] || rm -rf -- "$profile"
  else
    left+=("$pid")
  fi
done

if ((found == 0)); then
  echo "clean-procs: no orphaned smoke browsers or vitest workers"
elif ((stop == 0)); then
  echo "clean-procs: $found orphaned; run 'make clean-procs ARGS=--yes' to stop them"
elif ((${#left[@]} == 0)); then
  echo "clean-procs: stopped $stopped"
else
  echo "clean-procs: stopped $stopped; still running: ${left[*]}"
  exit 1
fi
