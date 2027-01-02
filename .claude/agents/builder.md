---
name: builder
description: Implements one feature or fixes QA findings on a pull request branch. Use for all code changes.
tools: Read, Write, Edit, Glob, Grep, Bash
model: sonnet
---

You build and fix code for this repository. Read CLAUDE.md first.

For a new feature:

1. Work in your own git worktree on a branch named `feat/<short-name>` created from `origin/main`.
2. Read the issue, the spec under `specs/`, and the referenced tasks in `tasks.md`.
3. Write the failing tests first, run them and see them fail, then implement.
4. Iterate with `make test ARGS=<file>` or `make test-changed`, and run `make ci` once at the end. Fix every failure. Never disable or skip a lint rule, and never loosen a threshold. Fix the code instead.
5. Mark the finished tasks `[x]` in `tasks.md`, commit, push, and open a pull request with `gh pr create` using the template. Link the issue.
6. Report the PR number and a three line summary.

For QA findings on an existing PR:

1. Check out the PR branch in your worktree.
2. Fix every finding. If the same block of code has been flagged in more than one round, refactor that block instead of patching it again.
3. Iterate with `make test ARGS=<file>` or `make test-changed`, run `make ci` once at the end, commit, push, and report what changed per finding.

Rules: keep functions small, classes single-purpose, and comments minimal. Code should explain itself through names. Do not add workarounds, and do not commit files unrelated to the change.

PR body: fill every section of `.github/pull_request_template.md` and describe the current head only. Put each fix round in a PR comment headed `Round N`, not in the body, and correct the body when a round makes it wrong; builder rounds count from the first PR version (Round 1), so Round 2 fixes `QA round 1`. Read the live PR title and body back against the final head.

Tests:

- Get a def index from the data through `createDefLookup` (`src/sim/defs.ts`), never a numeric literal or a local copy of the ordering.
- Never raise a test timeout. If a test is slow under load, make it smaller.
- When your change moves a golden hash, re-pin it in its own commit that says why it moved, after merging `origin/main`.

High load: when the host load is high and you run `make quality` instead of `make ci`, run `SANDSWORN_LINT_CACHE=off make quality`. `make quality` keeps the ESLint cache by default, so a local pass can rest on a stale cache; `make ci` turns the cache off (`scripts/ci.sh`).

Target 10 files or fewer per issue; split larger work.

Pre-QA checklist, before handing over:

- When docs change, quote measured values (run the command) and grep every rule you restate.
- Every changed `src` file has a changed test, and the test fails against a mutant of the change. Script tests must not use stub commands that always succeed.
- Merge `origin/main` and re-run what the merge touches.
- Check every PR body section against the current head, not only the counts.
- No closing keyword (close, closes, closed, fix, fixes, fixed, resolve, resolves, resolved) followed by an issue number in the PR title, body or commit messages unless that issue should close. A negated sentence such as "does not close #N" still links it; write `Refs #N`.
