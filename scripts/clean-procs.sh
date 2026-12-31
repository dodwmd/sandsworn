#!/usr/bin/env bash
set -euo pipefail
# Usage: clean-procs.sh [--yes] [directory]
# Lists, and with --yes stops, smoke browsers and vitest workers whose node launcher has exited, so
# their parent is no longer a node process. A directory limits it to processes whose working
# directory is under it. Only the current user's processes are considered.
stop=0
scope=""
for arg in "$@"; do
  case "$arg" in
    --yes) stop=1 ;;
    *) scope="$(realpath "$arg")" ;;
  esac
done

launcher_alive() {
  local ppid
  ppid="$(awk '{ print $4 }' "/proc/$1/stat" 2>/dev/null)" || return 0
  [[ "$(cat "/proc/$ppid/comm" 2>/dev/null)" == node ]]
}

orphan_kind() {
  local pid="$1" args="$2" kind
  if [[ "$args" == *--user-data-dir=*/ssw-* && "$args" != *--type=* ]]; then
    kind="smoke-browser"
  elif [[ "$args" == *vitest/dist/workers/* ]]; then
    kind="vitest-worker"
  else
    return 0
  fi
  launcher_alive "$pid" || echo "$kind"
}

in_scope() {
  [[ -z "$scope" ]] && return 0
  local cwd
  cwd="$(readlink "/proc/$1/cwd" 2>/dev/null)" || return 1
  [[ "$cwd" == "$scope" || "$cwd" == "$scope"/* ]]
}

stop_process() {
  local pid="$1" kind="$2" args="$3" target="$1" profile
  [[ "$kind" == smoke-browser ]] && target="-$pid"
  kill -TERM -- "$target" 2>/dev/null || return 0
  for _ in {1..50}; do
    kill -0 -- "$target" 2>/dev/null || break
    sleep 0.1
  done
  kill -KILL -- "$target" 2>/dev/null || true
  if [[ "$kind" == smoke-browser ]]; then
    profile="$(grep -o -- '--user-data-dir=[^ ]*' <<<"$args" | cut -d= -f2)"
    if [[ "$(basename "$profile")" == ssw-* ]]; then rm -rf -- "$profile"; fi
  fi
}

found=0
while read -r pid etimes rss args; do
  kind="$(orphan_kind "$pid" "$args")"
  [[ -n "$kind" ]] && in_scope "$pid" || continue
  found=$((found + 1))
  printf '%s pid %s, %d min old, %d MB, cwd %s\n' "$kind" "$pid" "$((etimes / 60))" "$((rss / 1024))" \
    "$(readlink "/proc/$pid/cwd" 2>/dev/null || echo unknown)"
  ((stop == 0)) || stop_process "$pid" "$kind" "$args"
done < <(ps -u "$(id -u)" -o pid=,etimes=,rss=,args= | grep -E -- '--user-data-dir=[^ ]*/ssw-|vitest/dist/workers/' || true)

if ((found == 0)); then
  echo "clean-procs: no orphaned smoke browsers or vitest workers"
elif ((stop == 1)); then
  echo "clean-procs: stopped $found"
else
  echo "clean-procs: $found orphaned; run 'make clean-procs ARGS=--yes' to stop them"
fi
