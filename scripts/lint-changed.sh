#!/usr/bin/env bash
set -euo pipefail
# ESLint on the .ts files changed since the merge-base with origin/main; full lint stays in CI.
cd "$(dirname "${BASH_SOURCE[0]}")/.."
mapfile -t files < <(./scripts/changed-files.sh)
if ((${#files[@]} == 0)); then
  echo "lint-changed: no changed .ts files against origin/main"
  exit 0
fi
exec pnpm exec eslint "$@" "${files[@]}"
