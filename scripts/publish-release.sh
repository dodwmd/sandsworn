#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
tag="${GITHUB_REF_NAME:?GITHUB_REF_NAME is required}"
gh release create "$tag" release/*.zip --title "$tag" --generate-notes --verify-tag
