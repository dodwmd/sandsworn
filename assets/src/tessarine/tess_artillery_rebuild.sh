#!/usr/bin/env bash
# Usage: assets/src/tessarine/tess_artillery_rebuild.sh
# Clean rebuild of the four artillery states. Per state, in fresh Blender processes: delete the baked maps, bake them again
# with the default samples, export the GLB into a scratch folder, compare the images embedded in it with those of the committed
# GLB (tess_harvester_images_same.py) and the geometry by its (position, UV) corners (assets/tools/compare_glb.py).
# Prints MAPS_SAME and GLB_SAME per state, MAPS_DIFFERENT / GLB_DIFFERENT on a difference, and exits non-zero on any
# difference or failed step. The PNG maps are gitignored, so a fresh checkout has none: the bake step creates them.
set -uo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/../../.." && pwd)"
units="$repo/public/models/tessarine/units"
maps="$here/tess_artillery_maps"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
status=0

run_blender() {
  local log="$1" script="$2"
  shift 2
  (cd "$repo" && nix-shell --run "blender -b --factory-startup --threads 6 --python-exit-code 1 --python $script -- $*") >"$log" 2>&1
}

run_python() {
  (cd "$repo" && nix-shell -p python3Packages.numpy --run "python3 $*")
}

rebuild_state() {
  local wear="$1" name="$2"
  rm -f "$maps/wear${wear}_base.png" "$maps/wear${wear}_normal.png" "$maps/wear${wear}_orm.png"
  run_blender "$work/bake$wear.log" assets/src/tessarine/tess_artillery_bake.py "$wear" || { cat "$work/bake$wear.log" >&2; echo "BAKE_FAILED wear=$wear" >&2; return 1; }
  export SANDSWORN_SIZE_CLASS=heavy-vehicle SANDSWORN_WEAR="$wear"
  run_blender "$work/$name.log" assets/tools/export_glb.py assets/src/tessarine/tess_artillery.py heavy-vehicle "$work/$name.glb" || { cat "$work/$name.log" >&2; echo "EXPORT_FAILED wear=$wear" >&2; return 1; }
  if run_python assets/src/tessarine/tess_harvester_images_same.py "$work/$name.glb" "$units/$name.glb" >"$work/$name.img" 2>&1; then
    echo "MAPS_SAME wear=$wear"
  else
    cat "$work/$name.img" >&2
    echo "MAPS_DIFFERENT wear=$wear" >&2
    status=1
  fi
  if run_python assets/tools/compare_glb.py "$work/$name.glb" "$units/$name.glb" >"$work/$name.cmp" 2>&1; then
    echo "GLB_SAME wear=$wear"
  else
    cat "$work/$name.cmp" >&2
    echo "GLB_DIFFERENT wear=$wear" >&2
    return 1
  fi
}

for pair in 100:artillery 60:artillery-wear60 25:artillery-wear25 0:artillery-wreck; do
  rebuild_state "${pair%%:*}" "${pair#*:}" || status=1
done
exit "$status"
