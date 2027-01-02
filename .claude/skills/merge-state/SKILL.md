---
name: "merge-state"
description: "Rebuild the merge state from GitHub in one read-only report: open PRs, latest QA round and its sha, checks, behind-main, blocked-owner, worktrees. Use after a session restart and before each merge decision."
---

# Merge state

Read-only. It rebuilds state from GitHub, not memory (CLAUDE.md, "After a session restart"), and feeds workflow steps 4-6. Run from the main checkout.

```bash
git fetch origin main
gh pr list --state open --json number,title,headRefName,headRefOid,labels,mergeStateStatus
make overlap
git worktree list
```

For each open PR `<n>`:

```bash
gh pr checks <n>
gh pr view <n> --json comments --jq '[.comments[] | select(.body | startswith("QA round"))] | last | .body'
git merge-base --is-ancestor <qa-sha> <headRefOid> && echo ancestor
git rev-list --count <headRefOid>..origin/main
```

Report one row per PR: number, head sha, the latest `QA round N` verdict and the sha it names, whether that sha is an ancestor of the head, checks, commits behind `origin/main`, and the `blocked-owner` label with its decision comment.

Mergeable (step 6) needs all of: the latest QA round is APPROVE on the current head sha, `gh pr checks` is green, no open major or blocker finding, no `blocked-owner` label. A PR behind main merges `origin/main` first. The earlier APPROVE stands only when its sha is an ancestor of the new head, the new commits are a clean merge of `origin/main`, and checks are green; any other new commit needs a fresh QA round. When `make overlap` lists a shared golden test file, see the `golden-update` skill.

Merging is the orchestrator's step: this skill only reports. Leftover worktrees and processes belong to `cleanup-agents` (`.claude/skills/cleanup-agents/SKILL.md`).
