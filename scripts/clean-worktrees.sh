#!/usr/bin/env bash
set -euo pipefail
# Usage: clean-worktrees.sh [--yes]
# Lists, and with --yes removes, worktrees under .claude/worktrees and local branches that hold
# nothing new: their commit is on origin/main or on a pull request head (open, merged or closed),
# no origin branch other than main still contains it, and the worktree is clean (gitignored files
# do not count and are deleted with it), unlocked, not in use, and neither its HEAD, its index nor
# any file outside node_modules changed in the last hour.
# Both modes first run `git fetch --prune origin` and mirror every refs/pull/*/head into
# refs/sandsworn/pull/*; only --yes removes worktrees or branches.
cd "$(dirname "${BASH_SOURCE[0]}")/.."
root="$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")"
remove=0
[[ "${1:-}" != --yes ]] || remove=1
git fetch --quiet --prune origin '+refs/heads/*:refs/remotes/origin/*' '+refs/pull/*/head:refs/sandsworn/pull/*'
mapfile -t busy < <(find /proc -mindepth 2 -maxdepth 2 -name cwd -printf '%l\n' 2>/dev/null | sort -u)

published() {
  local sha="$1"
  git merge-base --is-ancestor "$sha" origin/main && return 0
  if git for-each-ref --contains "$sha" --format='%(refname)' refs/remotes/origin |
    grep -qvE '^refs/remotes/origin/(main|HEAD)$'; then
    echo "an origin branch still contains it"
    return 1
  fi
  [[ -n "$(git for-each-ref --contains "$sha" --count=1 refs/sandsworn/pull)" ]] && return 0
  echo "commit is not on GitHub"
  return 1
}

in_use() {
  local dir="$1" cwd
  for cwd in "${busy[@]}"; do
    [[ "$cwd" == "$dir" || "$cwd" == "$dir"/* ]] && return 0
  done
  return 1
}

recent() {
  local dir="$1" log index
  log="$(git -C "$dir" rev-parse --path-format=absolute --git-path logs/HEAD)"
  index="$(git -C "$dir" rev-parse --path-format=absolute --git-path index)"
  [[ -n "$(find "$log" "$index" "$dir" -path "$dir/node_modules" -prune -o -mmin -60 -print -quit 2>/dev/null)" ]]
}

worktree_blocker() {
  local dir="$1" sha="$2" locked="$3"
  [[ -d "$dir" ]] || { echo "directory is gone; git worktree prune drops it"; return; }
  [[ -z "$locked" ]] || { echo "locked"; return; }
  in_use "$dir" && { echo "a process is running in it"; return; }
  [[ -z "$(git --no-optional-locks -C "$dir" status --porcelain 2>/dev/null)" ]] || { echo "uncommitted changes"; return; }
  recent "$dir" && { echo "used in the last hour"; return; }
  published "$sha" || true
}

declare -A checked_out=()
kept=0
worktrees=0
branches=0
while IFS='|' read -r dir sha branch locked; do
  [[ -z "$branch" ]] || checked_out[$branch]=1
  [[ "$dir" == "$root/.claude/worktrees/"* ]] || continue
  reason="$(worktree_blocker "$dir" "$sha" "$locked")"
  if [[ -n "$reason" ]]; then
    kept=$((kept + 1))
    echo "keep   ${dir#"$root"/} (${branch:-detached}): $reason"
    continue
  fi
  worktrees=$((worktrees + 1))
  echo "remove ${dir#"$root"/} (${branch:-detached ${sha:0:7}})"
  ((remove == 0)) || git worktree remove "$dir"
  [[ -z "$branch" ]] || unset "checked_out[$branch]"
done < <(git worktree list --porcelain | awk '
  /^worktree / { dir = substr($0, 10); sha = ""; branch = ""; locked = "" }
  /^HEAD / { sha = $2 }
  /^branch / { branch = substr($2, 12) }
  /^locked/ { locked = "locked" }
  /^$/ { print dir "|" sha "|" branch "|" locked }
')

while IFS=$'\t' read -r branch sha; do
  [[ "$branch" != main && -z "${checked_out[$branch]:-}" ]] || continue
  published "$sha" >/dev/null || continue
  branches=$((branches + 1))
  echo "remove branch $branch"
  ((remove == 0)) || git branch -q -D "$branch"
done < <(git for-each-ref --format='%(refname:short)%09%(objectname)' refs/heads)

summary="$worktrees worktrees and $branches branches; $kept worktrees kept"
if ((remove == 1)); then
  git worktree prune
  echo "clean-worktrees: removed $summary"
else
  echo "clean-worktrees: would remove $summary; run 'make clean-worktrees ARGS=--yes' to remove them"
fi
