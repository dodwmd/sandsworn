---
name: "merge-state"
description: "Rebuild the merge state from GitHub in one read-only report: open PRs, latest QA round and its sha, checks, behind-main, blocked-owner, worktrees. Use after a session restart and before each merge decision."
---

# Merge state

Read-only. The rules are CLAUDE.md, "Workflow" steps 4-6 and "After a session restart"; this skill only gathers the facts. Run from the main checkout.

```bash
git fetch origin
gh pr list --state open --limit 200 --json number,title,headRefName,headRefOid,labels,mergeStateStatus
make overlap
git worktree list
```

For each open PR `<n>` with head sha `<head>`:

```bash
gh pr checks <n>
gh pr view <n> --json comments --jq '[.comments[] | select(.body | startswith("QA round"))] | last | .body | split("\n")[0]'
git rev-list --count <head>..origin/main
git log --format=%B origin/main..<head>
```

The `gh pr view` line is the header of the latest comment, `QA round N on <qa-sha>`; the sha after `on` is `<qa-sha>`. Its verdict is on the next lines of that comment.

Does the earlier APPROVE still stand on `<head>`? Walk these in order and stop at the first failure.

1. `<qa-sha>` equals `<head>`: it stands. Stop.
2. `git merge-base --is-ancestor <qa-sha> <head>`: exit 0 continues. Exit 1 means not approved, because the branch was rewritten. Exit 128 means a sha is missing locally: run `git fetch origin` again.
3. `git rev-list --first-parent --no-merges <qa-sha>..<head>` must print nothing. Any sha printed is a commit of the branch that QA has not seen: not approved, a fresh QA round is needed.
4. `git rev-list --merges --first-parent <qa-sha>..<head>` lists the merge commits. For each `<merge>`, `git show --remerge-diff --format=%h <merge>` must print only the abbreviated sha and no diff. A diff means the merge changed code of its own: not approved.

It stands only when steps 1, or 2 to 4, all pass, and `gh pr checks <n>` is green. Squash merges take the title and every commit message: the `git log` line above lists them, and a closing keyword followed by an issue number in any of them closes that issue.

Report per PR: number, head sha, the QA verdict and its sha, the outcome of the steps, checks, commits behind `origin/main`, and the `blocked-owner` label with its decision comment. The merge is the orchestrator's, per CLAUDE.md step 6, pinned to the head sha with `--match-head-commit <head>` and with no admin override. Worktrees and processes: `.claude/skills/cleanup-agents/SKILL.md`. Shared golden test files in `make overlap`: `.claude/skills/golden-update/SKILL.md`.
