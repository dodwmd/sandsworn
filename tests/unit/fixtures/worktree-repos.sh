#!/usr/bin/env bash
set -euo pipefail
# Usage: worktree-repos.sh <dir> <clean-worktrees script>
# Builds <dir>/origin.git and a clone <dir>/repo with these worktrees under .claude/worktrees:
# merged (detached at a commit only on a pull request head), open (on a pushed branch),
# dirty (untracked file), local (unpushed commit), locked, busy (for a process to run in) and
# recent (checked out just now). All but merged must be kept.
dir="$1"
export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@example.invalid GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@example.invalid
git init -q --bare -b main "$dir/origin.git"
git clone -q "$dir/origin.git" "$dir/repo" 2>/dev/null
cd "$dir/repo"
mkdir scripts
cp "$2" scripts/clean-worktrees.sh
printf 'scripts/\n.claude/\n' >.git/info/exclude
commit() { echo "$1" >"$1" && git add "$1" && git commit -q -m "$1"; }
age() { touch -d '2 hours ago' "$(git -C "$1" rev-parse --path-format=absolute --git-path logs/HEAD)"; }
commit base
git push -q origin HEAD:main
git switch -q -c feat/merged
commit merged
git push -q origin HEAD:refs/pull/1/head
merged="$(git rev-parse HEAD)"
git switch -q -c feat/open main
commit open
git push -q origin feat/open
git switch -q main
trees=.claude/worktrees
git worktree add -q --detach "$trees/merged" "$merged"
git worktree add -q "$trees/open" feat/open
git worktree add -q --detach "$trees/dirty" "$merged"
echo x >"$trees/dirty/scratch.txt"
git worktree add -q --detach "$trees/local" "$merged"
(cd "$trees/local" && commit local)
git worktree add -q --detach "$trees/locked" "$merged"
git worktree lock "$trees/locked"
git worktree add -q --detach "$trees/busy" "$merged"
for tree in merged open dirty local locked busy; do age "$trees/$tree"; done
git worktree add -q --detach "$trees/recent" "$merged"
