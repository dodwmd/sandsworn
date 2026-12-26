#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
./scripts/quality.sh
./scripts/coverage.sh
./scripts/build.sh
