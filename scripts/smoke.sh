#!/usr/bin/env bash
set -euo pipefail
# Chromium needs TMPDIR (default /tmp) to be at most 51 characters long.
cd "$(dirname "${BASH_SOURCE[0]}")/.."
./scripts/build.sh
node --experimental-strip-types tests/smoke/smoke.ts
