#!/usr/bin/env bash
# Usage: assets/src/terrain/check_preview_determinism.sh [samples] [percent]
# Renders the preview sheets twice in separate Blender processes and fails when Blender fails, when a sheet is missing,
# when the two runs differ byte for byte, or, at the committed settings (32 samples, 100 percent), when the committed sheets
# under assets/renders/terrain differ from a fresh render. The default is a small render (8 samples, 25 percent): the scene
# and the seed are the same, so it proves the same build path in a fraction of the time.
set -uo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/../../.." && pwd)"
samples="${1:-8}"
percent="${2:-25}"
sheets=(preview_overview preview_azimuths preview_rts_far preview_rts_12px preview_materials)
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
for run in a b; do
  (cd "$repo" && timeout 900 nix-shell --run "blender -b --factory-startup --threads 6 --python-exit-code 1 --python '$here/preview_render.py' -- '$work/$run' $samples $percent") \
    >"$work/$run.log" 2>&1 || { cat "$work/$run.log"; echo "BLENDER FAILED in run $run" >&2; exit 1; }
done
status=0
for sheet in "${sheets[@]}"; do
  file="$sheet.png"
  if [ ! -s "$work/a/$file" ] || [ ! -s "$work/b/$file" ]; then echo "MISSING $file from a run" >&2; status=1; continue; fi
  if cmp -s "$work/a/$file" "$work/b/$file"; then echo "DETERMINISTIC $file $(sha256sum "$work/a/$file" | cut -c1-16)"; else echo "NOT DETERMINISTIC $file" >&2; status=1; fi
  if [ "$samples $percent" = "32 100" ] && ! cmp -s "$work/a/$file" "$repo/assets/renders/terrain/$file"; then
    echo "COMMITTED $file differs from a fresh render" >&2; status=1
  fi
done
exit "$status"
