#!/usr/bin/env bash
# Read-only. Lists process trees of the current user that run in this repo and
# are detached from every live claude process. It never kills or removes anything.
set -u

uid=$(id -u)
repo=$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")

declare -A parent pgid sid comm etimes rss args children
declare -a pids

load_processes() {
  local pid ppid pg se cm et rs rest
  while read -r pid ppid pg se cm et rs rest; do
    pids+=("$pid")
    parent[$pid]=$ppid pgid[$pid]=$pg sid[$pid]=$se comm[$pid]=$cm
    etimes[$pid]=$et rss[$pid]=$rs args[$pid]=$rest
    children[$ppid]="${children[$ppid]:-} $pid"
  done < <(ps -u "$uid" -o pid=,ppid=,pgid=,sid=,comm=,etimes=,rss=,args=)
}

is_claude() { [ "${comm[$1]:-}" = ".claude-unwrapp" ] || [ "${comm[$1]:-}" = "claude" ]; }

is_root() {
  local ppid=${parent[$1]}
  [ "$ppid" -le 1 ] || [ -z "${comm[$ppid]:-}" ] || [ "${comm[$ppid]}" = "systemd" ]
}

tree_of() {
  local pid=$1 child
  echo "$pid"
  for child in ${children[$pid]:-}; do tree_of "$child"; done
}

alive_outside() {
  local leader=$1 member
  [ -n "${comm[$leader]:-}" ] || return 1
  for member in "${tree[@]}"; do [ "$member" = "$leader" ] && return 1; done
  return 0
}

tree_has_claude() {
  local member
  for member in "${tree[@]}"; do is_claude "$member" && return 0; done
  return 1
}

is_owner_process() {
  local member
  for member in "${tree[@]}"; do
    case "${args[$member]}" in *blender* | *flutter* | *adb*) return 0 ;; esac
  done
  return 1
}

worktree_of() {
  case "$1" in
    "$repo"/.claude/worktrees/*) local rest=${1#"$repo"/.claude/worktrees/}; echo "${rest%% *}" ;;
    "$repo"*) echo "main-checkout" ;;
    *) echo "outside" ;;
  esac
}

worktree_lock() {
  git -C "$repo" worktree list --porcelain | awk -v p="$1" '$1=="worktree"{cur=$2} $1=="locked"&&cur==p{print "locked"}'
}

verdict() {
  local cwd=$1 leaders=$2
  if [ "$leaders" = yes ]; then echo "KEEP(leader alive)"; return; fi
  case "$cwd" in
    *"(deleted)") echo "LEFTOVER" ;;
    *) if [ -d "$cwd" ]; then echo "REVIEW(worktree exists)"; else echo "LEFTOVER"; fi ;;
  esac
}

print_root() {
  local root=$1 cwd wt leaders=no
  cwd=$(readlink "/proc/$root/cwd" 2>/dev/null || echo "?")
  wt=$(worktree_of "$cwd")
  [ "$wt" = outside ] && return 1
  alive_outside "${pgid[$root]}" && leaders=yes
  alive_outside "${sid[$root]}" && leaders=yes
  printf 'ROOT %s %s cwd=%s wt=%s %s pgid=%s sid=%s leader_alive=%s age_min=%d\n' \
    "$root" "$(verdict "$cwd" "$leaders")" "$cwd" "$wt" "$(worktree_lock "$repo/.claude/worktrees/$wt")" \
    "${pgid[$root]}" "${sid[$root]}" "$leaders" $((etimes[$root] / 60))
  local member
  for member in "${tree[@]}"; do
    printf '  %s ppid=%s rss_mb=%d %s\n' "$member" "${parent[$member]}" $((rss[$member] / 1024)) "${args[$member]:0:100}"
  done
}

main() {
  load_processes
  local any=no live_claude=no pid
  for pid in "${pids[@]}"; do is_claude "$pid" && live_claude=yes; done
  if [ "$live_claude" = no ]; then
    echo "no claude process found: nothing listed"
    return 0
  fi
  for pid in "${pids[@]}"; do
    is_root "$pid" || continue
    mapfile -t tree < <(tree_of "$pid")
    tree_has_claude && continue
    is_owner_process && continue
    print_root "$pid" && any=yes
  done
  [ "$any" = yes ] || echo "no detached trees in $repo"
}

main
