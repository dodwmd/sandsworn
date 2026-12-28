#!/usr/bin/env bash
set -euo pipefail
sha="${GITHUB_SHA:?GITHUB_SHA is required}"
git fetch --quiet origin main
if ! git merge-base --is-ancestor "$sha" origin/main; then
  echo "$sha is not on main; release tags must point at a commit on main" >&2
  exit 1
fi
