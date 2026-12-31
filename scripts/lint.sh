#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
pnpm exec eslint --cache --cache-location node_modules/.cache/eslint . "$@"
