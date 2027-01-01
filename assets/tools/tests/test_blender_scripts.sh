#!/usr/bin/env bash
# Usage: assets/tools/tests/test_blender_scripts.sh
# Runs real headless Blender through nix-shell: each wrapper must exit nonzero, with the expected message in its log,
# on a script exception; the export gate must skip the height floor only in the wreck state; the prop-1x1 class must pass
# a boulder-sized block and fail one outside its envelope while structure-medium passes small chunks; check_determinism.sh
# must pass a good run and fail a run whose outputs are missing, mismatched, empty or followed by a crash.
# CHECK_DETERMINISM_SCRIPT=<file> tests another copy of check_determinism.sh (for example origin/main's).
set -uo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
tools="$(dirname "$here")"
repo="$(cd "$tools/../.." && pwd)"
scratch="$(mktemp -d)"
trap 'rm -rf "$scratch"' EXIT
failures=0
determinism_script="${CHECK_DETERMINISM_SCRIPT:-$tools/check_determinism.sh}"

expect() {
  local want="$1" message="$2" name="$3"; shift 3
  "$@" >"$scratch/last.log" 2>&1
  local code=$?
  local exit_ok=0
  { [ "$want" = zero ] && [ "$code" -eq 0 ]; } || { [ "$want" = nonzero ] && [ "$code" -ne 0 ]; } || exit_ok=1
  if [ "$exit_ok" -eq 0 ] && grep -q -- "$message" "$scratch/last.log"; then
    echo "ok   $name"
  else
    echo "FAIL $name (exit $code, wanted $want with '$message')"; tail -5 "$scratch/last.log"
    failures=$((failures + 1))
  fi
}

in_nix_shell() {
  local cmd
  cmd="$(printf '%q ' "$@")"
  (cd "$repo" && timeout 300 nix-shell --run "$cmd")
}

export_lying_figure() {
  SANDSWORN_WEAR="$1" in_nix_shell blender -b --factory-startup --threads 6 --python-exit-code 1 \
    --python "$tools/export_glb.py" -- "$here/lying_figure.py" infantry "$scratch/lying-$1.glb"
}

export_prop_block() {
  SANDSWORN_PROP_SIZE="$1" in_nix_shell blender -b --factory-startup --threads 6 --python-exit-code 1 \
    --python "$tools/export_glb.py" -- "$here/prop_block.py" "$2" "$scratch/prop.glb"
}

# Copies the tools into their own repo root and, when given, applies one text replacement to dump_corners.py there.
determinism_sandbox() {
  local root="$scratch/sandbox-$1" old="${2:-}" new="${3:-}"
  mkdir -p "$root/assets" && cp -r "$tools" "$root/assets/tools" && ln -s "$repo/shell.nix" "$root/shell.nix"
  cp "$determinism_script" "$root/assets/tools/check_determinism.sh"
  [ -z "$old" ] || python3 -I - "$root/assets/tools/dump_corners.py" "$old" "$new" <<'PY'
import sys
path, old, new = sys.argv[1:]
text = open(path).read()
assert old in text, old
open(path, "w").write(text.replace(old, new))
PY
  echo "$root/assets/tools/check_determinism.sh"
}

check_stub() {
  timeout 300 "$1" "$here/stub_builder.py" 100
}

check_jittering_stub() {
  SANDSWORN_STUB_JITTER=1 check_stub "$1"
}

dump='json.dump({"wear": int(wear), "corners": len(rows), "sha256": digest, "rows": rows}, handle)'
mismatch="CORNERS line missing or not matching"

expect nonzero "deliberate crash" "run.sh exits nonzero when the model script raises" \
  timeout 300 "$tools/run.sh" "$here/crash_model.py" infantry "$scratch/run"
expect nonzero "deliberate crash" "check_determinism.sh exits nonzero when the builder raises" \
  timeout 300 "$(determinism_sandbox crash)" "$here/crash_model.py" 100
expect nonzero "height 0.20 outside class envelope" "export gate rejects a lying figure in a standing state" \
  export_lying_figure 100
expect zero "EXPORTED" "export gate accepts a lying figure in the wreck state" export_lying_figure 0
[ -s "$scratch/lying-0.glb" ] || { echo "FAIL wreck state wrote no GLB"; failures=$((failures + 1)); }
[ ! -e "$scratch/lying-100.glb" ] || { echo "FAIL standing state wrote a GLB"; failures=$((failures + 1)); }
expect zero "EXPORTED" "export gate reads wear 00 as the wreck state, as the model scripts do" export_lying_figure 00
expect zero "EXPORTED" "export gate reads wear ' 0' as the wreck state, as the model scripts do" export_lying_figure " 0"
expect nonzero "invalid literal" "export gate fails on a wear value the model scripts cannot parse" export_lying_figure abc
expect zero "EXPORTED" "export gate accepts a boulder-sized block as prop-1x1" export_prop_block 0.98,0.98,1.1 prop-1x1
expect nonzero "height 0.90 outside class envelope 1.00-1.20" "prop-1x1 rejects a block lower than the 1.0 height floor" \
  export_prop_block 0.98,0.98,0.9 prop-1x1
expect nonzero "width 0.90 outside class envelope 0.95-1.00" "prop-1x1 rejects a footprint under 0.95" \
  export_prop_block 0.9,0.98,1.1 prop-1x1
expect nonzero "length 1.10 outside class envelope 0.95-1.00" "prop-1x1 rejects a footprint over 1.0" \
  export_prop_block 0.98,1.1,1.1 prop-1x1
expect zero "EXPORTED" "structure-medium has no envelope, so a destruction chunk set exports" export_prop_block 0.4,0.4,0.24 structure-medium
expect zero "DETERMINISTIC wear=100 CORNERS wear=100 count=4" "check_determinism.sh passes a deterministic builder" \
  check_stub "$(determinism_sandbox good)"
expect nonzero "NOT DETERMINISTIC wear=100" "check_determinism.sh fails a nondeterministic builder" \
  check_jittering_stub "$(determinism_sandbox jitter)"
expect nonzero "$mismatch" "check_determinism.sh fails a missing CORNERS line" \
  check_stub "$(determinism_sandbox missing-line 'print(f"CORNERS' 'print(f"LOST')"
expect nonzero "$mismatch" "check_determinism.sh fails a CORNERS sha that does not match the json" \
  check_stub "$(determinism_sandbox wrong-sha '"sha256": digest' '"sha256": "0" * 64')"
expect nonzero "missing output corner json" "check_determinism.sh fails an empty json" \
  check_stub "$(determinism_sandbox empty-json "$dump" 'pass')"
expect nonzero "unexpected exit after json" "check_determinism.sh fails a crash after a valid json" \
  check_stub "$(determinism_sandbox late-crash $'\nmain()\n' $'\nmain()\nraise RuntimeError("unexpected exit after json")\n')"
exit "$failures"
