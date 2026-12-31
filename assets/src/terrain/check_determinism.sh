#!/usr/bin/env bash
# Usage: assets/src/terrain/check_determinism.sh [samples]
# Bakes every terrain texture twice in separate Blender processes and fails when any PNG differs byte for byte,
# or when the committed public/textures/terrain PNGs differ from a clean rebuild.
set -uo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/../../.." && pwd)"
samples="${1:-8}"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
for run in a b; do
  (cd "$repo" && timeout 600 nix-shell --run "blender -b --factory-startup --threads 6 --python $here/bake.py -- $work/$run $samples") \
    >"$work/$run.log" 2>&1 || { cat "$work/$run.log"; exit 1; }
done
status=0
for file in "$work"/a/*.png; do
  name="$(basename "$file")"
  if cmp -s "$file" "$work/b/$name"; then
    echo "DETERMINISTIC $name $(sha256sum "$file" | cut -c1-16)"
  else
    echo "NOT DETERMINISTIC $name" >&2; status=1
  fi
  if [ -f "$repo/public/textures/terrain/$name" ] && ! cmp -s "$file" "$repo/public/textures/terrain/$name"; then
    echo "COMMITTED $name differs from a clean rebuild" >&2; status=1
  fi
done
exit "$status"
