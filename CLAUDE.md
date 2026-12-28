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
4. If QA returns CHANGES_REQUESTED, spawn a `builder` agent to fix the findings on the PR branch, then spawn a new `qa` agent to re-review the entire PR. Repeat. If QA returns APPROVE with only minor findings, fix minors about the PR title or body by editing the PR, file each other minor as a `backlog` issue, then go to step 6.
5. If QA flags the same block of code in a second round, tell the builder to refactor that block rather than patch it. QA's REPEATS names each finding family (same rule or root cause, even in a different block) flagged in earlier `QA round` comments, with its count; when a family is flagged a third time, escalate: split the PR when the open findings fall in separate modules; otherwise post a decision comment on the PR with a recommended option and alternatives, label the PR `blocked-owner`, ask the owner a multiple-choice question, and resume when the owner answers. While `blocked-owner` is set, spawn no builder and do not merge; remove the label when resuming. There is no round cap.
6. When the latest `QA round` comment is APPROVE on the current head sha and `gh pr checks` is green, merge with `gh pr merge --squash --delete-branch`. Branch protection is strict, so a PR behind main merges `origin/main` first; that update keeps the earlier APPROVE only when the APPROVE sha is an ancestor of the new head, the new commits are only a clean merge of `origin/main`, and checks are green. Any other new commit needs a fresh QA round. Then pull `main` and move to the next issue.

Independent issues may run as parallel builder agents. Before starting a builder, compare the issue's likely `src` modules with the open PRs' files; on overlap, start it from `origin/main` after the first PR merges. Before merging, run `make overlap`; when it shows a shared golden test file, merge one PR, then the other merges `origin/main` and re-pins, which needs green CI and a fresh QA round (step 6). Never merge with red CI or an open major or blocker finding; minors are handled as in step 4.

After a session restart, rebuild state from GitHub, not memory: open PRs, the latest `QA round` comment on each, `blocked-owner` PRs and their decision comment, `gh pr checks`, and `git worktree list`.
