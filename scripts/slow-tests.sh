#!/usr/bin/env bash
set -euo pipefail
# Usage: slow-tests.sh globs|files
# Prints the slow tier from scripts/slow-tests.txt: the globs, or the test files they match.
cd "$(dirname "${BASH_SOURCE[0]}")/.."
globs() { grep -v -e '^#' -e '^$' scripts/slow-tests.txt; }
expand_files() {
  shopt -s globstar nullglob dotglob
  local glob path matched
  while read -r glob; do
    matched=0
    for path in $glob; do
      if [[ -f "$path" && "$path" == *.test.ts ]]; then
        echo "$path"
        matched=1
      fi
    done
    if ((matched == 0)); then
      echo "slow-tests.sh: no test file matches '$glob' from scripts/slow-tests.txt" >&2
      return 1
    fi
  done < <(globs)
}
case "${1:-}" in
  globs) globs ;;
  files) expand_files ;;
  *)
    echo "usage: slow-tests.sh globs|files" >&2
    exit 2
    ;;
esac
