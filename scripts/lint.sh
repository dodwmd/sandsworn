#!/usr/bin/env bash
set -euo pipefail
# The ESLint cache does not track cross-file type dependencies, so ci.sh sets SANDSWORN_LINT_CACHE=off.
cd "$(dirname "${BASH_SOURCE[0]}")/.."
case "${SANDSWORN_LINT_CACHE:-on}" in
  on) cache=(--cache --cache-location node_modules/.cache/eslint) ;;
  off) cache=() ;;
  *)
    echo "lint: SANDSWORN_LINT_CACHE must be 'on' or 'off', got '$SANDSWORN_LINT_CACHE'" >&2
    exit 2
    ;;
esac
pnpm exec eslint --max-warnings 0 "${cache[@]}" . "$@"
