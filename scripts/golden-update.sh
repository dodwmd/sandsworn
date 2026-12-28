#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
golden=tests/golden/hashes.json
if [[ -n "$(git status --porcelain)" ]]; then
  echo "golden-update: the working tree is dirty; commit or stash first so the diff shows only moved hashes" >&2
  exit 1
fi
mapfile -t files < <(grep -rl "expectGolden" tests --include='*.test.ts' --exclude-dir=golden)
echo '{}' >"$golden"
if ! GOLDEN_UPDATE=1 pnpm exec vitest run --no-file-parallelism "${files[@]}"; then
  echo "golden-update: a test failed in update mode; run: git checkout $golden" >&2
  exit 1
fi
moved=$(jq -nr --slurpfile old <(git show "HEAD:$golden") --slurpfile new "$golden" '
  ($old[0] | keys) + ($new[0] | keys) | unique[] as $id
  | select($old[0][$id] != $new[0][$id])
  | "\(if $old[0][$id] == null then "added" elif $new[0][$id] == null then "removed" else "changed" end) \($id)"')
echo "golden-update: scenarios moved:"
echo "${moved:-none}"
if grep -q ' control\.' <<<"$moved"; then
  echo "golden-update: CONTROL pins moved; they should move only when a hashed column or system changed:" >&2
  grep ' control\.' <<<"$moved" >&2
fi
git --no-pager diff --stat -- "$golden"
git --no-pager diff -U0 -- "$golden"
