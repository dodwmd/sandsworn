#!/usr/bin/env bash
set -euo pipefail
# Vite build without the typecheck, for runs where make typecheck has already passed. Stamps the
# build with the hash of its sources (dist.source-hash) so smoke.sh can tell a fresh dist from a stale one.
cd "$(dirname "${BASH_SOURCE[0]}")/.."
hash="$(./scripts/source-hash.sh)"
pnpm exec vite build
echo "$hash" >dist.source-hash
