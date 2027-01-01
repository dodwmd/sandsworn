#!/usr/bin/env bash
# Usage: assets/src/tessarine/tess_harvester_rebuild.sh
# Clean rebuild of the four harvester states. Per state, in fresh Blender processes: delete the baked maps, bake them again
# with the default samples, export the GLB into a scratch folder, and compare it with the committed GLB by its
# (position, UV) corners (assets/tools/compare_glb.py). Prints MAPS_SAME and GLB_SAME per state, MAPS_DIFFERENT when the new
# bake is not byte-identical to the one it replaced, and exits non-zero on any difference or failed step.
# The PNG maps are gitignored, so a fresh checkout has none: the bake step creates them.
set -uo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/../../.." && pwd)"
units="$repo/public/models/tessarine/units"
maps="$here/tess_harvester_maps"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
status=0

run_blender() {
  local log="$1" script="$2"
  shift 2
  (cd "$repo" && nix-shell --run "blender -b --factory-startup --threads 6 --python-exit-code 1 --python $script -- $*") >"$log" 2>&1
}

map_digest() {
  (cd "$maps" && cat "wear$1_base.png" "wear$1_normal.png" "wear$1_orm.png" 2>/dev/null | sha256sum | cut -d' ' -f1)
}

rebuild_state() {
  local wear="$1" name="$2" before after
  before="$(map_digest "$wear")"
  rm -f "$maps/wear${wear}_base.png" "$maps/wear${wear}_normal.png" "$maps/wear${wear}_orm.png"
  run_blender "$work/bake$wear.log" assets/src/tessarine/tess_harvester_bake.py "$wear" || { cat "$work/bake$wear.log" >&2; echo "BAKE_FAILED wear=$wear" >&2; return 1; }
  after="$(map_digest "$wear")"
  if [ "$before" = "$after" ]; then echo "MAPS_SAME wear=$wear"; else echo "MAPS_DIFFERENT wear=$wear" >&2; status=1; fi
  export SANDSWORN_SIZE_CLASS=heavy-vehicle SANDSWORN_WEAR="$wear"
  run_blender "$work/$name.log" assets/tools/export_glb.py assets/src/tessarine/tess_harvester.py heavy-vehicle "$work/$name.glb" || { cat "$work/$name.log" >&2; echo "EXPORT_FAILED wear=$wear" >&2; return 1; }
  if (cd "$repo" && nix-shell -p python3Packages.numpy --run "python3 assets/tools/compare_glb.py $work/$name.glb $units/$name.glb") >"$work/$name.cmp" 2>&1; then
    echo "GLB_SAME wear=$wear"
  else
    cat "$work/$name.cmp" >&2
    echo "GLB_DIFFERENT wear=$wear" >&2
    return 1
  fi
}

for pair in 100:harvester 60:harvester-wear60 25:harvester-wear25 0:harvester-wreck; do
  rebuild_state "${pair%%:*}" "${pair#*:}" || status=1
done
exit "$status"
