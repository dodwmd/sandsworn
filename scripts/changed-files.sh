#!/usr/bin/env bash
set -euo pipefail
# Prints the existing files ESLint lints (.ts, .js, .mjs, .cjs) changed since the merge-base with
# origin/main: committed, staged, unstaged and untracked.
cd "$(dirname "${BASH_SOURCE[0]}")/.."
base="$(git merge-base origin/main HEAD)"
{
  git diff -z --name-only "$base" --
  git ls-files -z --others --exclude-standard
} | LC_ALL=C sort -zu | while IFS= read -r -d '' file; do
  if [[ "$file" =~ \.(ts|js|mjs|cjs)$ && -f "$file" ]]; then echo "$file"; fi
done
