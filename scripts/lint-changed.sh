#!/usr/bin/env bash
set -euo pipefail
# ESLint on the lintable files changed since the merge-base with origin/main; full lint stays in CI.
cd "$(dirname "${BASH_SOURCE[0]}")/.."
list="$(./scripts/changed-files.sh)"
if [[ -z "$list" ]]; then
  echo "lint-changed: no changed lintable files against origin/main"
  exit 0
fi
mapfile -t files <<<"$list"
exec pnpm exec eslint --max-warnings 0 --no-warn-ignored "$@" "${files[@]}"
