#!/usr/bin/env bash
# Read-only. Lists process trees of the current user that run in this repo and
# are detached from every live claude process. It never kills or removes anything.
set -u

repo=$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")

declare -A parent pgid sid comm args children
declare -a pids tree

read_stat() {
  local stat rest
  stat=$(cat "/proc/$1/stat" 2>/dev/null) || return 1
  rest=${stat##*) }
  read -r _ parent["$1"] pgid["$1"] sid["$1"] _ <<<"$rest"
}

load_processes() {
  local dir pid
  for dir in /proc/[0-9]*; do
    pid=${dir#/proc/}
    [ -O "$dir" ] || continue
    read_stat "$pid" || continue
    comm[$pid]=$(cat "$dir/comm" 2>/dev/null) || continue
    args[$pid]=$(tr '\0' ' ' <"$dir/cmdline" 2>/dev/null)
    pids+=("$pid")
    children[${parent[$pid]}]="${children[${parent[$pid]}]:-} $pid"
  done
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

is_owner_tool() {
  case "${comm[$1]}" in blender* | flutter* | adb) return 0 ;; esac
  case "${args[$1]}" in *blender*) return 0 ;; esac
  return 1
}

tree_has_owner_tool() {
  local member
  for member in "${tree[@]}"; do is_owner_tool "$member" && return 0; done
  return 1
}

worktree_of() {
  local rest
  case "$1" in
    "$repo"/.claude/worktrees/*)
      rest=${1#"$repo"/.claude/worktrees/}
      echo "${rest%%/*}"
      ;;
    "$repo" | "$repo"/*) echo "main-checkout" ;;
    *) echo "outside" ;;
  esac
}

worktree_lock() {
  git -C "$repo" worktree list --porcelain |
    awk -v p="$1" '$1=="worktree"{cur=$2} $1=="locked"&&cur==p{print "locked"}'
}

verdict() {
  local wt=$1 cwd=$2 leader=$3
  if [ "$wt" = main-checkout ]; then
    echo "OWNER"
  elif [ "$leader" = yes ]; then
    echo "KEEP"
  elif [ "${cwd% (deleted)}" != "$cwd" ] || [ ! -d "$cwd" ]; then
    echo "LEFTOVER"
  else
    echo "REVIEW"
  fi
}

print_member() {
  local rss
  rss=$(ps -o rss= -p "$1" 2>/dev/null || echo 0)
  printf '  %s ppid=%s rss_mb=%d %s\n' "$1" "${parent[$1]}" $((rss / 1024)) "${args[$1]:0:100}"
}

print_root() {
  local root=$1 cwd wt leader=no age member
  cwd=$(readlink "/proc/$root/cwd" 2>/dev/null || echo "?")
  wt=$(worktree_of "${cwd% (deleted)}")
  [ "$wt" = outside ] && return 1
  alive_outside "${pgid[$root]}" && leader=yes
  alive_outside "${sid[$root]}" && leader=yes
  age=$(ps -o etimes= -p "$root" 2>/dev/null || echo 0)
  printf 'ROOT %s %s cwd=%s wt=%s %s pgid=%s sid=%s live_leader_outside_tree=%s age_min=%d\n' \
    "$root" "$(verdict "$wt" "$cwd" "$leader")" "$cwd" "$wt" \
    "$(worktree_lock "$repo/.claude/worktrees/$wt")" "${pgid[$root]}" "${sid[$root]}" "$leader" $((age / 60))
  for member in "${tree[@]}"; do print_member "$member"; done
}

any_claude() {
  local pid
  for pid in "${pids[@]}"; do is_claude "$pid" && return 0; done
  return 1
}

main() {
  local any=no pid
  load_processes
  if ! any_claude; then
    echo "no claude process found: nothing listed"
    return 0
  fi
  for pid in "${pids[@]}"; do
    is_root "$pid" || continue
    mapfile -t tree < <(tree_of "$pid")
    tree_has_claude && continue
    tree_has_owner_tool && continue
    print_root "$pid" && any=yes
  done
  [ "$any" = yes ] || echo "no detached trees in $repo"
}

main
