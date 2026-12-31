#!/usr/bin/env bash
# Usage: assets/tools/tests/test_blender_scripts.sh
# Runs real headless Blender: each wrapper must exit nonzero on a script exception, and the export gate must
# skip the height floor only in the wreck state (SANDSWORN_WEAR=0).
set -uo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
tools="$(dirname "$here")"
scratch="$(mktemp -d)"
trap 'rm -rf "$scratch"' EXIT
failures=0

expect() {
  local want="$1" name="$2"; shift 2
  "$@" >"$scratch/last.log" 2>&1
  local code=$?
  if { [ "$want" = zero ] && [ "$code" -eq 0 ]; } || { [ "$want" = nonzero ] && [ "$code" -ne 0 ]; }; then
    echo "ok   $name"
  else
    echo "FAIL $name (exit $code, wanted $want)"; tail -5 "$scratch/last.log"; failures=$((failures + 1))
  fi
}

export_lying_figure() {
  SANDSWORN_WEAR="$1" timeout 300 blender -b --factory-startup --threads 6 --python-exit-code 1 \
    --python "$tools/export_glb.py" -- "$here/lying_figure.py" infantry "$scratch/lying-$1.glb"
}

expect nonzero "run.sh exits nonzero when the model script raises" \
  timeout 300 "$tools/run.sh" "$here/crash_model.py" infantry "$scratch/run"
expect nonzero "check_determinism.sh exits nonzero when the builder raises" \
  timeout 300 "$tools/check_determinism.sh" "$here/crash_model.py" 100
expect nonzero "export gate rejects a lying figure in a standing state" export_lying_figure 100
expect zero "export gate accepts a lying figure in the wreck state" export_lying_figure 0
[ -s "$scratch/lying-0.glb" ] || { echo "FAIL wreck state wrote no GLB"; failures=$((failures + 1)); }
[ ! -e "$scratch/lying-100.glb" ] || { echo "FAIL standing state wrote a GLB"; failures=$((failures + 1)); }
exit "$failures"
