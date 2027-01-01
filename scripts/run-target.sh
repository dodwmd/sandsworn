#!/usr/bin/env bash
set -euo pipefail
# Usage: run-target.sh <target> [args...]; make runs every target through it.
# Caps the V8 heap of every node process at SANDSWORN_NODE_HEAP_MB (default 3072; a NODE_OPTIONS of
# your own comes after it and wins). A heap cap does not bound typed arrays, so outside CI, when a
# systemd user manager is available, the target also runs in a scope with MemoryMax set to
# SANDSWORN_MEMORY_MAX (default 8G; "off" disables it). The scope is stopped when the target
# ends or this script is interrupted or hung up, so nothing the target left behind keeps running.
cd "$(dirname "${BASH_SOURCE[0]}")/.."
target="$1"
shift
export NODE_OPTIONS="--max-old-space-size=${SANDSWORN_NODE_HEAP_MB:-3072}${NODE_OPTIONS:+ $NODE_OPTIONS}"
ceiling="${SANDSWORN_MEMORY_MAX:-8G}"
if [[ -n "${CI:-}" || "$ceiling" == off ]]; then
  exec "./scripts/$target.sh" "$@"
fi
if ! systemd-run --user --scope --quiet true 2>/dev/null; then
  echo "make $target: no systemd user manager, so no SANDSWORN_MEMORY_MAX ceiling" >&2
  exec "./scripts/$target.sh" "$@"
fi

unit="sandsworn-$target-$$.scope"
property() { systemctl --user show -p "$1" --value "$unit" 2>/dev/null; }
finish() {
  for _ in {1..50}; do
    [[ "$(property ActiveState)" == deactivating ]] || break
    sleep 0.1
  done
  if [[ "$(property Result)" == oom-kill ]]; then
    echo "make $target: killed at the $ceiling memory ceiling; SANDSWORN_MEMORY_MAX changes it" >&2
  fi
  systemctl --user stop "$unit" 2>/dev/null || true
  systemctl --user reset-failed "$unit" 2>/dev/null || true
}
pid=0
trap finish EXIT
# Ctrl-C reaches the target too: let it finish its own cleanup before the scope is stopped.
trap 'wait "$pid" || true; exit 130' INT
trap 'exit 143' TERM
trap 'exit 129' HUP

# A background command of a script ignores Ctrl-C unless it is reset; it keeps the terminal input.
status=0
env --default-signal=INT,QUIT systemd-run --user --scope --quiet --unit="$unit" \
  -p MemoryMax="$ceiling" -p MemorySwapMax=0 -p TimeoutStopSec=15s "./scripts/$target.sh" "$@" <&0 &
pid=$!
wait "$pid" || status=$?
exit "$status"
