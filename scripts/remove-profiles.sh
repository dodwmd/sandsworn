#!/usr/bin/env bash
set -euo pipefail
# Usage: remove-profiles.sh <profile>...
# Removes smoke browser profiles. A profile is removed only when its path names ssw-XXXXXX with no
# ".." component, it is not a symlink, and its resolved parent is the temp directory
# (${TMPDIR:-/tmp}), where the smoke creates it. The removal acts on the resolved path, so a parent
# re-pointed after the checks cannot redirect it. Any other path is kept and named.
tmp="$(realpath -m "${TMPDIR:-/tmp}")"
for profile in "$@"; do
  resolved="$tmp/${profile##*/}"
  if [[ "$profile" =~ ^/.*/ssw-[A-Za-z0-9]{6}$ && "$profile/" != */../* && ! -L "$profile" &&
    "$(realpath -m "$(dirname "$profile")")" == "$tmp" && ! -L "$resolved" ]]; then
    rm -rf -- "$resolved"
  else
    echo "kept browser profile $profile: not directly in $tmp" >&2
  fi
done
