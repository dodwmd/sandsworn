#!/usr/bin/env bash
set -euo pipefail
# Usage: clean-procs.sh [--yes] [directory]
# Lists, and with --yes stops, the current user's orphaned test processes. A process is orphaned
# only when all of these hold:
# - it is a vitest worker (a node executable whose last argument ends with
#   /vitest/dist/workers/forks.js and whose environment has VITEST and NODE_CHANNEL_FD) or a smoke
#   browser (a chromium or chrome executable with one argument --user-data-dir=<dir>/ssw-XXXXXX and
#   no --type= argument);
# - it was re-parented: its parent is pid 1 or a systemd user manager;
# - neither its process-group leader nor its session leader is alive outside its own process tree;
# - its working directory is deleted, outside this repository, or in a worktree under
#   .claude/worktrees where no other process works, other processes being those outside its tree
#   and outside the trees of other re-parented workers and browsers. The main checkout is never
#   touched.
# A directory argument limits it to processes whose working directory is under that directory.
# Each process is checked again (same start time, still orphaned, same identity) right before each
# signal, TERM and then KILL after 5 s; only processes seen gone are counted.
stop=0
scope=""
for arg in "$@"; do
  case "$arg" in
    --yes) stop=1 ;;
    *) scope="$(realpath "$arg")" ;;
  esac
done
repo="$(dirname "$(git -C "$(dirname "${BASH_SOURCE[0]}")" rev-parse --path-format=absolute --git-common-dir)")"
trees="$repo/.claude/worktrees"

declare -A parent=() group=() session=() kids=() cwd_of=() detached=()
candidates=()
kind=""
# One ps, one find and one grep: the process tree, every working directory, and the few
# processes whose arguments could make them a worker or a browser.
load() {
  local pid ppid pgid sid dir target
  parent=() group=() session=() kids=() cwd_of=() detached=() candidates=()
  while read -r pid ppid pgid sid; do
    parent[$pid]="$ppid" group[$pid]="$pgid" session[$pid]="$sid"
    kids[$ppid]="${kids[$ppid]:-} $pid"
  done < <(ps -u "$(id -u)" -o pid=,ppid=,pgid=,sid=)
  while read -r dir target; do
    cwd_of[${dir#/proc/}]="$target"
  done < <(find /proc -mindepth 2 -maxdepth 2 -user "$(id -u)" -name cwd -printf '%h %l\n' 2>/dev/null)
  while IFS=/ read -r _ _ pid _; do
    [[ -z "${parent[$pid]:-}" ]] || candidates+=("$pid")
  done < <(grep -lzE -e '/vitest/dist/workers/forks\.js$' -e '^--user-data-dir=/.*/ssw-[A-Za-z0-9]{6}$' \
    /proc/[0-9]*/cmdline 2>/dev/null || true)
  for pid in "${candidates[@]}"; do
    identify "$pid" && reparented "$pid" || continue
    for target in $(tree_of "$pid"); do detached[$target]=1; done
  done
}

tree_of() {
  local child
  echo "$1"
  for child in ${kids[$1]:-}; do tree_of "$child"; done
}

exe_name() {
  local exe
  exe="$(readlink "/proc/$1/exe" 2>/dev/null)" || return 0
  echo "${exe##*/}"
}

has_env_names() {
  local pid="$1" name
  shift
  for name in "$@"; do
    grep -qz "^$name=" "/proc/$pid/environ" 2>/dev/null || return 1
  done
}

# Sets kind to "vitest-worker" or "smoke-browser <profile>" when pid is one of them.
identify() {
  local pid="$1" argv=() arg profiles=() exe
  kind=""
  { mapfile -d "" -t argv <"/proc/$pid/cmdline"; } 2>/dev/null || return 1
  ((${#argv[@]} > 1)) || return 1
  if [[ "${argv[-1]}" == */vitest/dist/workers/forks.js ]]; then
    [[ "$(exe_name "$pid")" == node ]] && has_env_names "$pid" VITEST NODE_CHANNEL_FD || return 1
    kind=vitest-worker
    return 0
  fi
  for arg in "${argv[@]}"; do
    [[ "$arg" != --type=* ]] || return 1
    [[ ! "$arg" =~ ^--user-data-dir=(/.*/ssw-[A-Za-z0-9]{6})$ ]] || profiles+=("${BASH_REMATCH[1]}")
  done
  ((${#profiles[@]} == 1)) || return 1
  exe="$(exe_name "$pid")"
  [[ "$exe" == chromium || "$exe" == chrome ]] || return 1
  kind="smoke-browser ${profiles[0]}"
}

# The user manager is not dumpable, so its exe link cannot be read; its comm can.
reparented() {
  local ppid="${parent[$1]}" name
  [[ "$ppid" != 1 ]] || return 0
  name="$(exe_name "$ppid")"
  [[ -n "$name" ]] || name="$(cat "/proc/$ppid/comm" 2>/dev/null)"
  [[ "$name" == systemd ]]
}

leader_outside() {
  local pid="$1" tree="$2" leader
  for leader in "${group[$pid]}" "${session[$pid]}"; do
    [[ -n "${parent[$leader]:-}" && " $tree " != *" $leader "* ]] && return 0
  done
  return 1
}

cwd_kept() {
  local tree="$2" cwd="${cwd_of[$1]:-}" rel worktree other
  [[ "$cwd" != *" (deleted)" ]] || return 1
  [[ "$cwd" == "$repo" || "$cwd" == "$repo"/* ]] || return 1
  [[ "$cwd" == "$trees"/* ]] || return 0
  rel="${cwd#"$trees"/}"
  worktree="$trees/${rel%%/*}"
  for other in "${!cwd_of[@]}"; do
    [[ " $tree " != *" $other "* && -z "${detached[$other]:-}" ]] || continue
    [[ "${cwd_of[$other]}" == "$worktree" || "${cwd_of[$other]}" == "$worktree"/* ]] && return 0
  done
  return 1
}

# The one orphan predicate: identity, re-parented, no live leader outside its tree, cwd not kept.
# Leaves the identity in kind.
orphaned() {
  local pid="$1" tree
  [[ -n "${parent[$pid]:-}" ]] && identify "$pid" && reparented "$pid" || return 1
  tree="$(tree_of "$pid" | xargs)"
  ! leader_outside "$pid" "$tree" && ! cwd_kept "$pid" "$tree"
}

in_scope() {
  local cwd="${cwd_of[$1]:-}"
  cwd="${cwd% (deleted)}"
  [[ -z "$scope" || "$cwd" == "$scope" || "$cwd" == "$scope"/* ]]
}

# Prints the start time of a live (not zombie) process.
start_of() {
  local stat fields
  { read -r stat <"/proc/$1/stat"; } 2>/dev/null || return 1
  read -r -a fields <<<"${stat##*) }"
  [[ "${fields[0]}" != Z ]] && echo "${fields[19]}"
}

same_start() {
  [[ "$(start_of "$1")" == "$2" ]]
}

# Signals every found process that is, right now, the same process (start time) and still
# orphaned with the same identity; leaves those signalled in pending.
signal_all() {
  local signal="$1" pid target
  load
  pending=()
  for pid in "${!found[@]}"; do
    same_start "$pid" "${found[$pid]%%|*}" && orphaned "$pid" && [[ "$kind" == "${found[$pid]#*|}" ]] || continue
    target="$pid"
    [[ "$kind" != smoke-browser* || "${group[$pid]}" != "$pid" ]] || target="-$pid"
    kill "-$signal" -- "$target" 2>/dev/null || true
    pending+=("$pid")
  done
}

# Waits up to 5 s for the pending processes to go; leaves the survivors in pending.
await_pending() {
  local pid alive
  for _ in {1..50}; do
    alive=()
    for pid in "${pending[@]}"; do
      ! same_start "$pid" "${found[$pid]%%|*}" || alive+=("$pid")
    done
    pending=("${alive[@]}")
    ((${#pending[@]} > 0)) || return 0
    sleep 0.1
  done
}

load
declare -A found=()
for pid in "${candidates[@]}"; do
  in_scope "$pid" || continue
  orphaned "$pid" && start="$(start_of "$pid")" || continue
  found[$pid]="$start|$kind"
  printf '%s pid %s, cwd %s\n' "${kind%% *}" "$pid" "${cwd_of[$pid]:-unknown}"
done

stopped=0
left=()
pending=()
if ((stop == 1 && ${#found[@]} > 0)); then
  signal_all TERM
  await_pending
  ((${#pending[@]} == 0)) || { signal_all KILL && await_pending; }
  for pid in "${!found[@]}"; do
    if same_start "$pid" "${found[$pid]%%|*}"; then
      left+=("$pid")
    else
      stopped=$((stopped + 1))
      wanted="${found[$pid]#*|}"
      [[ "$wanted" != smoke-browser* ]] || "$(dirname "${BASH_SOURCE[0]}")/remove-profiles.sh" "${wanted#smoke-browser }"
    fi
  done
fi

if ((${#found[@]} == 0)); then
  echo "clean-procs: no orphaned smoke browsers or vitest workers"
elif ((stop == 0)); then
  echo "clean-procs: ${#found[@]} orphaned; run 'make clean-procs ARGS=--yes' to stop them"
elif ((${#left[@]} == 0)); then
  echo "clean-procs: stopped $stopped"
else
  echo "clean-procs: stopped $stopped; still running: ${left[*]}"
  exit 1
fi
