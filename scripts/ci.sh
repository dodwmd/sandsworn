#!/usr/bin/env bash
set -euo pipefail
# The same checks as .github/workflows/ci.yml: quality typechecks once, bundle builds once, and smoke
# serves that bundle. Smoke runs last and alone, as it loads the machine heavily (see slot.sh).
# Lint runs without the ESLint cache so a local green matches CI.
cd "$(dirname "${BASH_SOURCE[0]}")/.."
SANDSWORN_LINT_CACHE=off ./scripts/quality.sh
./scripts/coverage.sh
./scripts/bundle.sh
./scripts/smoke.sh
