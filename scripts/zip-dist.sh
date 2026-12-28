#!/usr/bin/env bash
set -euo pipefail
export TZ=UTC
cd "$(dirname "${BASH_SOURCE[0]}")/.."
dist="${DIST_DIR:-dist}"
out_dir="${OUT_DIR:-release}"
version="$(node -p 'require("./package.json").version')"
if [[ -n "${RELEASE_TAG:-}" && "$RELEASE_TAG" != "v$version" ]]; then
  echo "tag $RELEASE_TAG does not match package.json version $version" >&2
  exit 1
fi
[[ -f "$dist/index.html" ]] || { echo "$dist/index.html missing; run make build" >&2; exit 1; }
name="sandsworn-$version"
staging="$(mktemp -d)"
trap 'rm -rf "$staging"' EXIT
cp -r "$dist" "$staging/$name"
chmod -R u=rwX,go=rX "$staging/$name"
find "$staging/$name" -exec touch -h -d '2000-01-01 00:00:00 UTC' {} +
mkdir -p "$out_dir"
archive="$(cd "$out_dir" && pwd)/$name.zip"
rm -f "$archive"
(cd "$staging" && find "$name" -type f | LC_ALL=C sort | zip -X -q -9 "$archive" -@)
echo "$archive"
