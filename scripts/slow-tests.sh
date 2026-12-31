#!/usr/bin/env bash
set -euo pipefail
# Usage: slow-tests.sh globs|files
# Prints the slow tier from scripts/slow-tests.txt: the globs, or the test files they match.
cd "$(dirname "${BASH_SOURCE[0]}")/.."
globs() { grep -v -e '^#' -e '^$' scripts/slow-tests.txt; }
case "${1:-}" in
  globs) globs ;;
  files)
    shopt -s globstar nullglob
    while read -r glob; do
      for path in $glob; do
        if [[ -f "$path" && "$path" == *.test.ts ]]; then echo "$path"; fi
      done
    done < <(globs)
    ;;
  *)
    echo "usage: slow-tests.sh globs|files" >&2
    exit 2
    ;;
esac
