#!/usr/bin/env bash
set -euo pipefail
# Prints the existing .ts files changed since the merge-base with origin/main: committed, staged,
# unstaged and untracked.
cd "$(dirname "${BASH_SOURCE[0]}")/.."
base="$(git merge-base origin/main HEAD)"
{
  git diff --name-only --diff-filter=d "$base" --
  git ls-files --others --exclude-standard
} | sort -u | while read -r file; do
  if [[ "$file" == *.ts && -f "$file" ]]; then echo "$file"; fi
done
