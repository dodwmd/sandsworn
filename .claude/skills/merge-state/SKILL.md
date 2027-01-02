---
name: "merge-state"
description: "Rebuild the merge state from GitHub in one read-only report: open PRs, latest QA round and its sha, checks, behind-main, blocked-owner, worktrees. Use after a session restart and before each merge decision."
---

# Merge state

Read-only. Rules are CLAUDE.md, "Workflow" steps 4-6 and "After a session restart"; this skill only gathers the facts. Run from the main checkout.

```bash
git fetch origin
gh pr list --state open --limit 200 --json number,title,headRefName,headRefOid,labels,mergeStateStatus
make overlap
git worktree list
```

For each open PR `<n>` with head `<head>`:

```bash
gh pr checks <n>
gh pr view <n> --json comments,commits --jq '[.comments[] | select(.body | startswith("QA round"))] | last | .body'
git merge-base --is-ancestor <qa-sha> <head>; echo $?
git rev-list --no-merges <qa-sha>..<head>
git show --remerge-diff <head>
git rev-list --count <head>..origin/main
```

- The ancestor check prints 0 for an ancestor and 1 for not; 128 means a sha is missing locally, so fetch again.
- `git rev-list --no-merges <qa-sha>..<head>` must print nothing, and `git show --remerge-diff <head>` must show no change, for the earlier APPROVE to stand after a merge of `origin/main`. Any other commit needs a fresh QA round.
- Squash merges take the title and every commit message: a closing keyword followed by an issue number in any of them closes that issue. Grep the title, body and `git log --format=%B origin/main..<head>` for one.

Report per PR: number, head sha, latest QA verdict and its sha, the results above, checks, commits behind `origin/main`, and the `blocked-owner` label with its decision comment. The merge is the orchestrator's, per CLAUDE.md step 6, pinned to the head sha with `--match-head-commit <head>` and with no admin override. Worktrees and processes: `cleanup-agents` (`.claude/skills/cleanup-agents/SKILL.md`). Shared golden test files in `make overlap`: `golden-update` (`.claude/skills/golden-update/SKILL.md`).
