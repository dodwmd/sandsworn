#!/usr/bin/env bash
# Usage: assets/tools/check_determinism.sh <builder.py> <wear...>
# Builds the low poly in two separate Blender processes per wear state and fails when the (position, UV) corner
# multisets differ or the committed wear<N>_uv.npy does not match the built mesh.
set -uo pipefail
[ $# -ge 2 ] || { echo "usage: $0 <builder.py> <wear...>" >&2; exit 2; }
here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/../.." && pwd)"
builder="$(realpath "$1")"; shift
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
status=0
for wear in "$@"; do
  for run in a b; do
    (cd "$repo" && nix-shell --run "blender -b --factory-startup --threads 6 --python $here/dump_corners.py -- $builder $wear $work/$wear-$run.json") \
      >"$work/$wear-$run.log" 2>&1 || { cat "$work/$wear-$run.log"; status=1; }
  done
  if cmp -s "$work/$wear-a.json" "$work/$wear-b.json"; then
    echo "DETERMINISTIC wear=$wear $(grep -h '^CORNERS' "$work/$wear-a.log")"
  else
    echo "NOT DETERMINISTIC wear=$wear" >&2; status=1
  fi
done
exit "$status"
