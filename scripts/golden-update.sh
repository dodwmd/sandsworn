#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
if [[ -n "$(git status --porcelain)" ]]; then
  echo "golden-update: the working tree is dirty; commit or stash first so the diff shows only moved hashes" >&2
  exit 1
fi
mapfile -t files < <(grep -rl "expectGolden" tests --include='*.test.ts' --exclude-dir=golden)
GOLDEN_UPDATE=1 pnpm exec vitest run --no-file-parallelism "${files[@]}"
git --no-pager diff --stat -- tests/golden/hashes.json
git --no-pager diff -U0 -- tests/golden/hashes.json
