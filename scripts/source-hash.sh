#!/usr/bin/env bash
set -euo pipefail
# Prints one hash of every file the production build reads, so a dist can be matched to its sources.
cd "$(dirname "${BASH_SOURCE[0]}")/.."
inputs=()
for path in src public index.html vite.config.ts tsconfig.json package.json pnpm-lock.yaml tests/workerHeap.ts; do
  [[ ! -e "$path" ]] || inputs+=("$path")
done
find "${inputs[@]}" -type f -print0 | LC_ALL=C sort -z | xargs -0 sha256sum | sha256sum | cut -d' ' -f1
