#!/usr/bin/env bash
set -euo pipefail
# The fast tier: the whole suite except the slow tier listed in scripts/slow-tests.txt.
cd "$(dirname "${BASH_SOURCE[0]}")/.."
excludes=()
while read -r glob; do excludes+=(--exclude "$glob"); done < <(./scripts/slow-tests.sh globs)
exec ./scripts/vitest-slot.sh "${excludes[@]}" "$@"
