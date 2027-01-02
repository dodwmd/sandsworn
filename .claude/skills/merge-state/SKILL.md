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
gh pr view <n> --json comments --jq '[.comments[] | select(.body | startswith("QA round"))] | last // "" | if . == "" then "" else .body | split("\n")[0] end'
git rev-list --count <head>..origin/main
git log --format=%B origin/main..<head>
```

The `gh pr view` line prints the header of the latest QA comment, `QA round N on <qa-sha>`; the sha after `on` is `<qa-sha>`, and its verdict is on the next lines of that comment. An empty line means no QA comment: not approved.

## Does the earlier APPROVE still stand on `<head>`?

CLAUDE.md step 6: the earlier APPROVE stands only when the APPROVE sha is an ancestor of the new head, the new commits are only a clean merge of `origin/main`, and checks are green. Any other new commit needs a fresh QA round. Run these in order and stop at the first failure.

1. `<qa-sha>` equals `<head>`: it stands. Stop here.
2. `git merge-base --is-ancestor <qa-sha> <head>`: exit 0 continues. Exit 1: not approved (the branch was rewritten). Exit 128 means a sha is missing locally: run `git fetch origin` once and repeat; still 128 after a fetch: not approved.
3. `git rev-list --first-parent --no-merges <qa-sha>..<head>` must print nothing. A sha printed is a commit QA has not seen: a fresh QA round is needed.
4. `git rev-list --merges --first-parent <qa-sha>..<head>` lists the merge commits. For each `<merge>`, both must hold: `git merge-base --is-ancestor <merge>^2 origin/main` exits 0, so it merges `origin/main` and not some other branch; and `git show --remerge-diff --format=%h <merge>` prints only the sha, so the merge changed no code of its own. Either failing: a fresh QA round is needed.

It stands only when step 1, or steps 2 to 4, pass and `gh pr checks <n>` is green. Worked examples, run on real shas:

- Approved sha equals head: step 1, stands.
- PR #634, approved at `60e33171`, head `db8ddf51`: step 3 prints nothing, step 4 lists `db8ddf51`, its second parent is an ancestor of `origin/main` and its remerge-diff is empty: stands.
- A fix commit after the approval: step 3 prints its sha: a fresh QA round is needed.
- A merge of a side branch instead of `origin/main`: step 4 `git merge-base --is-ancestor <merge>^2 origin/main` exits 1: a fresh QA round is needed.

Squash merges take the title and every commit message: the `git log` line above lists them, and a closing keyword followed by an issue number in any of them closes that issue.

Report per PR: number, head sha, the QA verdict and its sha, the outcome of the steps, checks, commits behind `origin/main`, and the `blocked-owner` label with its decision comment. The merge is the orchestrator's, per CLAUDE.md step 6, pinned to the head sha with `--match-head-commit <head>` and with no admin override. Worktrees and processes: `.claude/skills/cleanup-agents/SKILL.md`. Shared golden test files in `make overlap`: `.claude/skills/golden-update/SKILL.md`.
