#!/usr/bin/env bash
set -euo pipefail
# Vite build without the typecheck, for runs where make typecheck has already passed. Stamps the
# build with the hash of its sources (dist.source-hash) so smoke.sh can tell a fresh dist from a stale one.
# The stamp is removed before the build and written only after it succeeds, so no stamp survives a
# failed or interrupted build.
cd "$(dirname "${BASH_SOURCE[0]}")/.."
hash="$(./scripts/source-hash.sh)"
rm -f dist.source-hash dist.source-hash.tmp
pnpm exec vite build
echo "$hash" >dist.source-hash.tmp
mv dist.source-hash.tmp dist.source-hash
