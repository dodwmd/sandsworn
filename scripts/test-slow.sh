#!/usr/bin/env bash
set -euo pipefail
# The slow tier: only the test files matched by scripts/slow-tests.txt.
cd "$(dirname "${BASH_SOURCE[0]}")/.."
listed=$(./scripts/slow-tests.sh files)
if [[ -z "$listed" ]]; then
  echo "test-slow.sh: scripts/slow-tests.txt lists no slow test files" >&2
  exit 1
fi
mapfile -t files <<<"$listed"
exec ./scripts/vitest-slot.sh "${files[@]}" "$@"
