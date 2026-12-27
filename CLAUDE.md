# Sandsworn

Original browser RTS (TypeScript, Babylon.js, Vite) inspired by a desert-planet setting. All names, art and text are original. Project rules live in `.specify/memory/constitution.md`. The current feature is in `specs/001-first-level-vertical-slice/`.

## Commands

`make help` lists targets. Common: `make setup`, `make run`, `make test`, `make build`, `make quality`, `make ci`. Chain them: `make test build run`. Pass test args with `make test ARGS="tests/unit/fixed.test.ts"`. Each target calls a script in `scripts/`.

## Standards

- ESLint (strict type-checked, complexity 10, cognitive complexity 15, max 60 lines per function, one class per file, max 4 params), Prettier, dependency-cruiser layer rules, knip dead-code, jscpd duplication, coverage thresholds. `make ci` runs them all.
- Never disable a lint rule or loosen a threshold. Fix the code.
- Comments are minimal. No workaround patterns.
- Sim and AI code is deterministic and never imports render, UI, game, worker, Babylon or DOM.

## Workflow: you are the orchestrator

The main session manages agents and merges PRs. It does not write feature code.

1. Pick the next issue labelled `backlog`. If there are none, spawn the `product-owner` agent to fill the backlog.
2. Spawn a `builder` agent (worktree isolation) for the issue. It opens the PR. The brief names the issue and anything not in the issue; standing rules live in `.claude/agents/builder.md`, not in the brief.
3. When the PR exists, spawn a `qa` agent to review the whole PR. CI starts on the PR in parallel. QA posts its verdict as a PR comment headed `QA round N`.
4. If QA returns CHANGES_REQUESTED, spawn a `builder` agent to fix the findings on the PR branch, then spawn a new `qa` agent to re-review the entire PR. Repeat.
5. If QA flags the same block of code in a second round, tell the builder to refactor that block rather than patch it. If the same finding family (same rule or root cause, even in a different block) is flagged a third time, escalate: split the PR when the open findings fall in separate modules; otherwise post a decision comment on the PR with a recommended option and alternatives, label the PR `blocked-owner`, ask the owner a multiple-choice question, and resume when the owner answers. Rounds that end in APPROVE with only minor findings do not count. There is no round cap.
6. When QA says APPROVE and `gh pr checks` is green, merge with `gh pr merge --squash --delete-branch`. Then pull `main` and move to the next issue.

Independent issues may run as parallel builder agents. Before starting a builder, compare the issue's likely `src` modules with `make overlap` and the open PRs' files. If they overlap, wait for the first PR to merge (or start the second from `origin/main` after it merges). When `make overlap` shows a shared golden test file, merge one PR, then have the other merge `origin/main`, re-pin and pass CI again before it merges. Never merge with red CI or an open QA finding.

After a session restart, rebuild state from GitHub, not memory: open PRs, the latest `QA round` comment on each, `gh pr checks`, and `git worktree list`.
