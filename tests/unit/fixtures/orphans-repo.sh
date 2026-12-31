#!/usr/bin/env bash
set -euo pipefail
action="${1:?action required}"
root="${2:?directory required}"
repo="$root/repo"
worktrees="$repo/.claude/worktrees"
export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@example.invalid
export GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@example.invalid

setup() {
  mkdir -p "$repo" "$root/bin" "$root/repo-sibling"
  mkfifo "$root/fifo"
  git init -q -b main "$repo"
  git -C "$repo" commit -q --allow-empty -m init
  for name in agent-a agent-locked agent-gone; do
    git -C "$repo" worktree add -q "$worktrees/$name" -b "$name"
  done
  git -C "$repo" worktree lock "$worktrees/agent-locked"
  mkdir -p "$worktrees/agent-locked/src/sim"
  for name in claude blender "npm exec" fake; do
    cp "$(command -v bash)" "$root/bin/$name"
  done
}

case "$action" in
  setup) setup ;;
  remove-worktree) git -C "$repo" worktree remove --force "$worktrees/${3:?name required}" ;;
  *) echo "unknown action: $action" >&2; exit 2 ;;
esac
