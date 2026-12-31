#!/usr/bin/env bash
set -euo pipefail
# Usage: run-target.sh <target> [args...]; make runs every target through it.
# Caps the V8 heap of every node process at SANDSWORN_NODE_HEAP_MB (default 3072; a NODE_OPTIONS of
# your own comes after it and wins). A heap cap does not bound typed arrays, so outside CI, when a
# systemd user manager is available, the target also runs in a scope with MemoryMax set to
# SANDSWORN_MEMORY_MAX (default 8G; "off" disables it).
cd "$(dirname "${BASH_SOURCE[0]}")/.."
target="$1"
shift
export NODE_OPTIONS="--max-old-space-size=${SANDSWORN_NODE_HEAP_MB:-3072}${NODE_OPTIONS:+ $NODE_OPTIONS}"
ceiling="${SANDSWORN_MEMORY_MAX:-8G}"
if [[ -n "${CI:-}" || "$ceiling" == off ]] || ! systemd-run --user --scope --quiet true 2>/dev/null; then
  exec "./scripts/$target.sh" "$@"
fi
status=0
systemd-run --user --scope --quiet -p MemoryMax="$ceiling" -p MemorySwapMax=0 "./scripts/$target.sh" "$@" ||
  status=$?
if ((status == 137)); then
  echo "make $target: killed at the $ceiling memory ceiling; SANDSWORN_MEMORY_MAX changes it" >&2
fi
exit "$status"
