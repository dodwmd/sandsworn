#!/usr/bin/env bash
# Usage: assets/src/tessarine/ridge_skiff_verify.sh
# Runs every ridge skiff check against the committed GLBs: format, envelope, tree, pivots, damage, wear, ground gap and TEAM
# (ridge_skiff_check), piece connectivity, seal, colour rules, the value split and its darker-canvas mutant, UV files, clearance, determinism of the built mesh, and a clean rebuild that must
# export the same GLBs (GLB_SAME). Exits non-zero when any step fails.
set -uo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/../../.." && pwd)"
units="$repo/public/models/tessarine/units"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
status=0
STATES="100:ridge-skiff 60:ridge-skiff-wear60 25:ridge-skiff-wear25 0:ridge-skiff-wreck"

numpy_run() { (cd "$repo" && nix-shell -p python3Packages.numpy --run "python3 $*"); }
blender_run() { (cd "$repo" && nix-shell --run "blender -b --factory-startup --threads 6 --python-exit-code 1 --python $*"); }
step() { local label="$1"; shift; if "$@"; then echo "PASS $label"; else echo "FAIL $label"; status=1; fi; }

step check numpy_run "$here/ridge_skiff_check.py" "$units"
step connect numpy_run "$here/ridge_skiff_connect.py" "$units"
step seal numpy_run "$here/ridge_skiff_seal.py" "$units"
step colour numpy_run "$here/ridge_skiff_texels.py" "$units"
step value_selftest numpy_run "$here/ridge_skiff_value.py" "$units"
step uv blender_run "$here/ridge_skiff_uv_check.py"
step clearance blender_run "$here/ridge_skiff_clearance.py"
step determinism "$repo/assets/tools/check_determinism.sh" "$here/ridge_skiff.py" 100 60 25 0

rebuild() {
  local pair wear name
  for pair in $STATES; do
    wear="${pair%%:*}"; name="${pair##*:}"
    (cd "$repo" && SANDSWORN_WEAR="$wear" SANDSWORN_SIZE_CLASS=light-vehicle nix-shell --run \
      "blender -b --factory-startup --threads 6 --python-exit-code 1 --python assets/tools/export_glb.py -- $here/ridge_skiff.py light-vehicle $work/$name.glb") >"$work/$name.log" 2>&1 || return 1
    numpy_run "$repo/assets/tools/compare_glb.py" "$units/$name.glb" "$work/$name.glb" >/dev/null || { echo "GLB_DIFFERS $name"; return 1; }
  done
  echo GLB_SAME
}
step rebuild rebuild
exit $status
