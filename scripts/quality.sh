#!/usr/bin/env bash
set -euo pipefail
# Runs the quality steps in parallel inside this target's one memory scope (see run-target.sh), so the
# V8 heap cap applies to each step and MemoryMax to all of them together. Each step's output is
# buffered and printed whole, in step order, only when the step fails.
cd "$(dirname "${BASH_SOURCE[0]}")/.."
read -ra steps <<<"${SANDSWORN_QUALITY_STEPS:-typecheck lint format-check deps dead dup}"
logs=$(mktemp -d)
trap 'rm -rf "$logs"' EXIT
pids=()
stop_steps() {
  kill -TERM -- "${pids[@]/#/-}" 2>/dev/null || true
  exit "$1"
}
trap 'stop_steps 130' INT
trap 'stop_steps 143' TERM
trap 'stop_steps 129' HUP
for step in "${steps[@]}"; do
  setsid "./scripts/$step.sh" >"$logs/$step" 2>&1 &
  pids+=($!)
done
failed=()
for i in "${!steps[@]}"; do
  wait "${pids[$i]}" || failed+=("${steps[$i]}")
done
for step in "${failed[@]}"; do
  printf '\n===== %s failed =====\n' "$step"
  cat "$logs/$step"
done
if ((${#failed[@]} > 0)); then
  echo "quality: failed steps: ${failed[*]}" >&2
  exit 1
fi
echo "quality: ${steps[*]} passed"
