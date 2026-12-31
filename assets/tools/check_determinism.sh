#!/usr/bin/env bash
# Usage: assets/tools/check_determinism.sh <builder.py> <wear...>
# Builds the low poly in two separate Blender processes per wear state and fails when a run exits nonzero, a run's
# expected outputs (corner json and CORNERS log line) are missing or disagree, the (position, UV) corner multisets
# differ, or the committed wear<N>_uv.npy does not match the built mesh.
set -uo pipefail
[ $# -ge 2 ] || { echo "usage: $0 <builder.py> <wear...>" >&2; exit 2; }
here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/../.." && pwd)"
builder="$(realpath "$1")"; shift
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
status=0

run_dump() {
  local wear="$1" stem="$work/$1-$2" cmd
  cmd="blender -b --factory-startup --threads 6 --python-exit-code 1 --python $(printf '%q ' \
    "$here/dump_corners.py" -- "$builder" "$wear" "$stem.json")"
  (cd "$repo" && nix-shell --run "$cmd") >"$stem.log" 2>&1
}

run_outputs_ok() {
  local stem="$work/$1-$2" digest
  [ -s "$stem.json" ] || { echo "wear=$1 run $2: missing output corner json" >&2; return 1; }
  digest="$(sed -n 's/^CORNERS.* sha256=//p' "$stem.log")"
  [ -n "$digest" ] && grep -q "\"sha256\": \"$digest\"" "$stem.json" \
    || { echo "wear=$1 run $2: CORNERS line missing or not matching its json" >&2; return 1; }
}

for wear in "$@"; do
  complete=1
  for run in a b; do
    run_dump "$wear" "$run" || { cat "$work/$wear-$run.log"; status=1; complete=0; }
    run_outputs_ok "$wear" "$run" || { status=1; complete=0; }
  done
  [ "$complete" -eq 1 ] || continue
  if cmp -s "$work/$wear-a.json" "$work/$wear-b.json"; then
    echo "DETERMINISTIC wear=$wear $(grep -h '^CORNERS' "$work/$wear-a.log")"
  else
    echo "NOT DETERMINISTIC wear=$wear" >&2; status=1
  fi
done
exit "$status"
