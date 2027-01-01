#!/usr/bin/env bash
set -euo pipefail
# Vitest watch mode on the tests affected by changes since the merge-base with origin/main.
# vitest runs every test when package.json or a vite/vitest config is among the changes, so the
# watcher holds one of SANDSWORN_WATCH_SLOTS (default 1) machine-wide "watch" slots, separate from
# the full-run slots. Watchers from several worktrees queue, which bounds the machine to the
# full-run slots plus the watch slots, each with one slot's share of the CPUs (#381).
cd "$(dirname "${BASH_SOURCE[0]}")/.."
base="$(git merge-base origin/main HEAD)"
workers="$(./scripts/vitest-workers.sh)"
exec ./scripts/slot.sh watch "${SANDSWORN_WATCH_SLOTS:-1}" pnpm exec vitest --changed "$base" --passWithNoTests \
  --maxWorkers="$workers" "$@"
