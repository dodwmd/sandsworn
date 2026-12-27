#!/usr/bin/env bash
set -euo pipefail
# Lists files changed by more than one open pull request, with the PR numbers.
cd "$(dirname "${BASH_SOURCE[0]}")/.."
gh pr list --state open --limit 100 --json number,files \
  --jq '.[] | .number as $n | .files[] | "\(.path)\t#\($n)"' |
  sort |
  awk -F'\t' '
    $1 == path { prs = prs " " $2; count++; next }
    { if (count > 1) print path ":" prs; path = $1; prs = $2; count = 1 }
    END { if (count > 1) print path ":" prs }
  '
