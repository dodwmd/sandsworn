#!/usr/bin/env bash
# Usage: assets/tools/run.sh <model.py|model.blend> <size_class> <outdir> [render_turntable args...]
set -uo pipefail
[ $# -ge 3 ] || { echo "usage: $0 <model> <size_class> <outdir> [--engine cycles] [--turntable N]" >&2; exit 2; }
here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/../.." && pwd)"
model="$(realpath "$1")"; class="$2"; out="$(realpath -m "$3")"; shift 3
mkdir -p "$out"
export SANDSWORN_SIZE_CLASS="$class"

blender_run() {
  local script="$1" log="$out/$2.log"; shift 2
  local cmd="blender -b --factory-startup --python-exit-code 1 --python $(printf '%q ' "$script" -- "$@")"
  (cd "$repo" && nix-shell --run "$cmd") >"$log" 2>&1
  local code=$?
  grep -E "^(BUDGET|EXPORTED|RENDER_DONE)|Error|Traceback" "$log"
  return $code
}

blender_run "$here/export_glb.py" export "$model" "$class" "$out/$(basename "${model%.*}").glb"
export_code=$?
blender_run "$here/render_turntable.py" render "$model" "$out" "$@"
render_code=$?
[ "$render_code" -eq 0 ] || exit "$render_code"
exit "$export_code"
