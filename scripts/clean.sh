#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
rm -rf dist dist.source-hash release coverage node_modules/.cache/tsc node_modules/.cache/prettier
