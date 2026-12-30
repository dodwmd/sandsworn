#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
tag="${GITHUB_REF_NAME:?GITHUB_REF_NAME is required}"
notes=()
[[ -f "release-notes/$tag.md" ]] && notes=(--notes-file "release-notes/$tag.md")
gh release create "$tag" release/*.zip --title "$tag" --generate-notes --verify-tag "${notes[@]}"
