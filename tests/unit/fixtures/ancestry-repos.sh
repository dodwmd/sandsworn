#!/usr/bin/env bash
set -euo pipefail
root="${1:?directory required}"
scenario="${2:?scenario required}"
export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@example.invalid
export GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@example.invalid
origin="$root/origin"
work="$root/work"

commit() {
  echo "$2" > "$1/$2"
  git -C "$1" add "$2"
  git -C "$1" commit -q -m "$2"
}

git init -q -b main "$origin"
commit "$origin" base
git clone -q "$origin" "$work"

case "$scenario" in
  on-main) sha="$(git -C "$work" rev-parse HEAD)" ;;
  behind)
    sha="$(git -C "$work" rev-parse HEAD)"
    commit "$origin" later
    ;;
  fresh)
    commit "$origin" fresh
    sha="$(git -C "$origin" rev-parse HEAD)"
    ;;
  off-main)
    git -C "$work" checkout -q -b side
    commit "$work" side
    sha="$(git -C "$work" rev-parse HEAD)"
    ;;
  *)
    echo "unknown scenario: $scenario" >&2
    exit 2
    ;;
esac

echo "$work"
echo "$sha"
