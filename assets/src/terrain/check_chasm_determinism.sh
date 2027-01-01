#!/usr/bin/env bash
# Usage: assets/src/terrain/check_chasm_determinism.sh
# Bakes the three chasm maps twice in separate Blender processes and builds the GLB twice with plain python. Fails when a
# process fails, when a file is missing from either run, when the runs differ, or when the committed files differ from a rebuild.
set -uo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/../../.." && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
expected=(chasm-floor chasm-wall chasm-depth)
for run in a b; do
  (cd "$repo" && timeout 600 nix-shell --run "blender -b --factory-startup --threads 6 --python-exit-code 1 --python '$here/chasm_bake.py' -- '$work/$run'") \
    >"$work/$run.log" 2>&1 || { cat "$work/$run.log"; echo "BLENDER FAILED in run $run" >&2; exit 1; }
  python3 "$here/chasm_build.py" "$work/$run/chasm.glb" >/dev/null || { echo "GLB BUILD FAILED in run $run" >&2; exit 1; }
done
status=0
check() {
  local name="$1" file="$2" committed="$3"
  if [ ! -f "$work/a/$file" ] || [ ! -f "$work/b/$file" ]; then echo "MISSING $file from a run" >&2; status=1; return; fi
  if cmp -s "$work/a/$file" "$work/b/$file"; then echo "DETERMINISTIC $file $(sha256sum "$work/a/$file" | cut -c1-16)"; else echo "NOT DETERMINISTIC $file" >&2; status=1; fi
  if ! cmp -s "$work/a/$file" "$committed"; then echo "COMMITTED $name differs from a clean rebuild" >&2; status=1; fi
}
for name in "${expected[@]}"; do check "$name" "$name.png" "$repo/public/textures/terrain/$name.png"; done
check chasm.glb chasm.glb "$repo/public/models/world/terrain/chasm.glb"
exit "$status"
