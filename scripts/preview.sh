#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
pnpm exec vite preview --host "${HOST:-127.0.0.1}" --port "${PORT:-4173}"
