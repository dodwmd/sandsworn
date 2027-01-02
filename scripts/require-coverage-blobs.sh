#!/usr/bin/env bash
set -euo pipefail
# Vitest names each shard's blob blob-<index>-<count>.json, so the shard count comes from the
# --shard=N/M the shards ran with. Fails unless every index 1..count is present exactly once.
dir="${1:?usage: require-coverage-blobs.sh <blob-dir>}"
shopt -s nullglob
pattern='^blob-([0-9]+)-([0-9]+)\.json$'
declare -A present=()
count=""
for file in "$dir"/blob-*.json; do
  name="$(basename "$file")"
  if [[ ! "$name" =~ $pattern ]]; then
    echo "unexpected blob name: $name" >&2
    exit 1
  fi
  if [[ -n "$count" && "$count" != "${BASH_REMATCH[2]}" ]]; then
    echo "blobs disagree on the shard count: $count and ${BASH_REMATCH[2]}" >&2
    exit 1
  fi
  count="${BASH_REMATCH[2]}"
  present[$((10#${BASH_REMATCH[1]}))]=1
done
if [[ -z "$count" ]]; then
  echo "no coverage blobs in $dir" >&2
  exit 1
fi
for index in "${!present[@]}"; do
  if ((index < 1 || index > count)); then
    echo "blob $index is outside 1..$count" >&2
    exit 1
  fi
done
missing=()
for ((index = 1; index <= count; index++)); do
  [[ -n "${present[$index]:-}" ]] || missing+=("$index")
done
if ((${#missing[@]} > 0)); then
  echo "coverage blobs: ${#present[@]} of $count arrived, missing shard ${missing[*]}; re-run the whole workflow" >&2
  exit 1
fi
echo "coverage blobs: all $count arrived"
