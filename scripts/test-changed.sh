#!/usr/bin/env bash
set -euo pipefail
# Runs the tests affected by changes since the merge-base with origin/main. The affected set can
# be most of the suite, so the run takes a vitest slot like any whole-suite run.
cd "$(dirname "${BASH_SOURCE[0]}")/.."
exec ./scripts/vitest-slot.sh --changed "$(git merge-base origin/main HEAD)" --passWithNoTests "$@"
