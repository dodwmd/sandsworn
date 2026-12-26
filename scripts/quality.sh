#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
./scripts/typecheck.sh
./scripts/lint.sh
./scripts/format-check.sh
./scripts/deps.sh
./scripts/dead.sh
./scripts/dup.sh
