#!/usr/bin/env bash
set -euo pipefail
# Lists files changed by more than one open pull request, with the PR numbers.
# Exits non-zero when gh truncated the PR list or a PR's file list.
cd "$(dirname "${BASH_SOURCE[0]}")/.."
limit=200
rows=$(gh pr list --state open --limit "$limit" --json number,files,changedFiles --jq '
  "count\t\(length)",
  (.[] | select((.files | length) < .changedFiles)
    | "truncated\t#\(.number)\t\(.files | length)\t\(.changedFiles)"),
  (.[] | {n: .number, f: .files[].path} | "file\t\(.f)\t#\(.n)")')
status=0
awk -F'\t' -v limit="$limit" '
  $1 == "count" && $2 >= limit { print "overlap: " $2 " open PRs returned, the --limit; raise it" > "/dev/stderr"; bad = 1 }
  $1 == "truncated" { print "overlap: " $2 " lists " $3 " of " $4 " changed files; check it by hand" > "/dev/stderr"; bad = 1 }
  END { exit bad }
' <<<"$rows" || status=1
awk -F'\t' '$1 == "file" { print $2 "\t" $3 }' <<<"$rows" | LC_ALL=C sort -t$'\t' -k1,1 -k2.2n |
  awk -F'\t' '
    $1 == path { prs = prs " " $2; count++; next }
    { if (count > 1) { print path ":" prs; found = 1 } path = $1; prs = $2; count = 1 }
    END {
      if (count > 1) { print path ":" prs; found = 1 }
      if (!found) print "no overlapping files"
    }
  '
exit "$status"
