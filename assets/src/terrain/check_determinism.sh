#!/usr/bin/env bash
# Usage: assets/src/terrain/check_determinism.sh [samples] [bake script]
# Bakes every terrain texture twice in separate Blender processes and fails when Blender fails, when any of the
# expected PNGs is missing from either run, when the two runs differ byte for byte, or when the committed
# public/textures/terrain PNGs differ from a clean rebuild.
set -uo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/../../.." && pwd)"
samples="${1:-8}"
bake="${2:-$here/bake.py}"
expected=(sand-open sand-dune sand-packed sand-pan rock-bedrock rock-scree slab pit-normal)
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
for run in a b; do
  (cd "$repo" && timeout 600 nix-shell --run "blender -b --factory-startup --threads 6 --python-exit-code 1 --python $bake -- $work/$run $samples") \
    >"$work/$run.log" 2>&1 || { cat "$work/$run.log"; echo "BLENDER FAILED in run $run" >&2; exit 1; }
done
status=0
for name in "${expected[@]}"; do
  file="$name.png"
  if [ ! -f "$work/a/$file" ] || [ ! -f "$work/b/$file" ]; then
    echo "MISSING $file from a bake run" >&2; status=1; continue
  fi
  if cmp -s "$work/a/$file" "$work/b/$file"; then
    echo "DETERMINISTIC $file $(sha256sum "$work/a/$file" | cut -c1-16)"
  else
    echo "NOT DETERMINISTIC $file" >&2; status=1
  fi
  if ! cmp -s "$work/a/$file" "$repo/public/textures/terrain/$file"; then
    echo "COMMITTED $file differs from a clean rebuild" >&2; status=1
  fi
done
exit "$status"
