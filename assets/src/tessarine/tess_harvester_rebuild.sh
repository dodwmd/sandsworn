#!/usr/bin/env bash
# Usage: assets/src/tessarine/tess_harvester_rebuild.sh
# Exports the four harvester states into a scratch folder from the committed maps and UV files in a fresh Blender process
# each, and compares every GLB with the committed one by its (position, UV) corners (assets/tools/compare_glb.py).
# Prints GLB_SAME wear=<n> per state and exits non-zero when any differs or an export fails.
set -uo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/../../.." && pwd)"
units="$repo/public/models/tessarine/units"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
status=0

export_state() {
  local wear="$1" name="$2" cmd
  cmd="blender -b --factory-startup --threads 6 --python-exit-code 1 --python assets/tools/export_glb.py -- assets/src/tessarine/tess_harvester.py heavy-vehicle $work/$name.glb"
  (cd "$repo" && SANDSWORN_SIZE_CLASS=heavy-vehicle SANDSWORN_WEAR="$wear" nix-shell --run "$cmd") >"$work/$name.log" 2>&1
}

for pair in 100:harvester 60:harvester-wear60 25:harvester-wear25 0:harvester-wreck; do
  wear="${pair%%:*}"
  name="${pair#*:}"
  if ! export_state "$wear" "$name"; then
    cat "$work/$name.log" >&2
    echo "EXPORT_FAILED wear=$wear" >&2
    status=1
    continue
  fi
  if (cd "$repo" && nix-shell -p python3Packages.numpy --run "python3 assets/tools/compare_glb.py $work/$name.glb $units/$name.glb") >"$work/$name.cmp" 2>&1; then
    echo "GLB_SAME wear=$wear"
  else
    cat "$work/$name.cmp" >&2
    echo "GLB_DIFFERENT wear=$wear" >&2
    status=1
  fi
done
exit "$status"
