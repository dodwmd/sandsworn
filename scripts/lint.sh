#!/usr/bin/env bash
set -euo pipefail
# The ESLint cache does not track cross-file type dependencies, so ci.sh sets SANDSWORN_LINT_CACHE=off.
cd "$(dirname "${BASH_SOURCE[0]}")/.."
cache=(--cache --cache-location node_modules/.cache/eslint)
if [[ "${SANDSWORN_LINT_CACHE:-on}" == "off" ]]; then
  cache=()
fi
pnpm exec eslint --max-warnings 0 "${cache[@]}" . "$@"
