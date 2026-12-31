#!/usr/bin/env bash
set -euo pipefail
# The slow tier: only the test files matched by scripts/slow-tests.txt.
cd "$(dirname "${BASH_SOURCE[0]}")/.."
mapfile -t files < <(./scripts/slow-tests.sh files)
exec ./scripts/vitest-slot.sh "${files[@]}" "$@"
