#!/usr/bin/env bash
# Usage: assets/src/tessarine/tess_figure_rebuild.sh <model key> <model id> <entry script> <maps folder> [export]
# Called by tess_infantry_rebuild.sh and tess_marksman_rebuild.sh, which name the figure.
# Clean rebuild of the four states of a Tessarine figure. Per state, in fresh Blender processes: delete the baked maps, bake them
# again with the default samples, compare them with the images embedded in the committed GLB (tess_infantry_maps_same.py), export
# the GLB into a scratch folder, and compare it with the committed GLB by its (position, UV) corners (assets/tools/compare_glb.py).
# Prints MAPS_SAME and GLB_SAME per state, MAPS_DIFFERENT when the new bake is not pixel-identical to the committed maps, and
# exits non-zero on any difference or failed step. With `export` the scratch GLBs replace the committed ones instead of being
# compared (first build, or after a deliberate change). The PNG maps are gitignored, so a fresh checkout has none: the bake step
# creates them and the committed GLB is the reference.
set -uo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/../../.." && pwd)"
units="$repo/public/models/tessarine/units"
key="$1" id="$2" entry="$3" maps="$here/$4"
mode="${5:-compare}"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
status=0

run_blender() {
  local log="$1" script="$2"
  shift 2
  (cd "$repo" && nix-shell --run "timeout 900 blender -b --factory-startup --threads 6 --python-exit-code 1 --python $script -- $*") >"$log" 2>&1
}

compare_maps() {
  local wear="$1" name="$2"
  [ "$mode" = "export" ] && return 0
  if (cd "$repo" && nix-shell -p python3Packages.numpy --run "python3 assets/src/tessarine/tess_infantry_maps_same.py $units/$name.glb $maps $wear"); then
    echo "MAPS_SAME wear=$wear"
  else
    echo "MAPS_DIFFERENT wear=$wear" >&2
    status=1
  fi
}

compare_state() {
  local wear="$1" name="$2"
  if (cd "$repo" && nix-shell -p python3Packages.numpy --run "python3 assets/tools/compare_glb.py $work/$name.glb $units/$name.glb") >"$work/$name.cmp" 2>&1; then
    echo "GLB_SAME wear=$wear"
  else
    cat "$work/$name.cmp" >&2
    echo "GLB_DIFFERENT wear=$wear" >&2
    return 1
  fi
}

rebuild_state() {
  local wear="$1" name="$2"
  rm -f "$maps/wear${wear}_base.png" "$maps/wear${wear}_normal.png" "$maps/wear${wear}_orm.png"
  run_blender "$work/bake$wear.log" assets/src/meridian/figure_bake.py "$key" "$wear" || { cat "$work/bake$wear.log" >&2; echo "BAKE_FAILED wear=$wear" >&2; return 1; }
  compare_maps "$wear" "$name"
  export SANDSWORN_SIZE_CLASS=infantry SANDSWORN_WEAR="$wear"
  run_blender "$work/$name.log" assets/tools/export_glb.py "assets/src/tessarine/$entry" infantry "$work/$name.glb" || { cat "$work/$name.log" >&2; echo "EXPORT_FAILED wear=$wear" >&2; return 1; }
  if [ "$mode" = "export" ]; then cp "$work/$name.glb" "$units/$name.glb"; echo "EXPORTED wear=$wear"; else compare_state "$wear" "$name"; fi
}

mkdir -p "$units"
for pair in "100:$id" "60:$id-wear60" "25:$id-wear25" "0:$id-wreck"; do
  rebuild_state "${pair%%:*}" "${pair#*:}" || status=1
done
exit "$status"
