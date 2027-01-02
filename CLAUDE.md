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

## Code map

- `src/sim`: deterministic simulation (`fixed.ts` fixed-point maths, `rng.ts` seeded `Rng`, `defs.ts` def lookup; subfolders `enemy/`, `wyrm/`, `lift/`). `src/ai`: enemy AI; consumes snapshots, emits commands.
- `src/worker`: runs the sim and AI off the main thread (`sim.worker.ts`). `src/game`: main-thread shell; `simClient.ts` talks to the worker, presenters feed render and UI.
- `src/render`: Babylon.js scene, camera, meshes. `src/ui`: DOM HUD, menus, input, audio. `src/shared`: neutral ids, terrain codes, tick rate. `src/main.ts`: entry.
- Runtime data flow: the sim (with the AI) runs in the worker, posts snapshots, and `game` hands them to `render` and `ui`; `src/game/protocol.ts` is the worker message contract. Imports differ from this flow (`game` imports `sim` directly), and the bans are in `guardrails.cjs`.
- Other: `tests/` (`unit`, `integration`, `data`, `golden`, `ui`, `perf`, `smoke`), `scripts/` (one script per make target, plus helpers that are not targets such as `slot.sh`, `vitest-slot.sh`, `run-target.sh`, `changed-files.sh`, `slow-tests.sh`, `source-hash.sh`), `specs/`, `docs/art-bible/`, `assets/README.md` (Blender to GLB).

## Content recipe

Content is JSON under `src/data`, loaded in two ways.

1. Collections (`units.json`, `structures.json`, `factions.json`, `levels/`, `story/`): `schema.ts` defines the shapes and `loader.ts` (`loadGameData`) parses them, indexes by id and runs `refChecks.ts` and the `*Checks.ts` cross-checks; problems go through the `Report` callback and `fail()`. A new file only loads once `content.ts` imports it into `rawGameContent` (`levels` is an array, `story` is one file; spread a new story file into it). Each level needs a briefing, a debrief-win and a debrief-lose per faction in `story/`, listed in the level's `storyRefs`. `src/main.ts` and `src/worker/simFactory.ts` pass that object to `loadGameData`. Update `tests/data/bundledContent.test.ts`, which pins the level ids and the two faction ids, and add `tests/data` cases.
2. Single objects (`rules.json`, `damageMultipliers.json`, `seatColors.json`): each has its own module (`rules.ts`, `damageMultipliers.ts`, `seatColors.ts`) with a zod schema and `parseOrThrow.ts`. The JSON is imported where it is used and parsed by `loadRules` (`sim/gameSystems.ts`, `game/battleHost.ts`), `loadDamageMultipliers` (`sim/gameSystems.ts`) or `loadSeatColors` (`render/meshes.ts`). Tests are `tests/data/rules.test.ts`, `damageMultipliers.test.ts` and `seatColors.test.ts`.

## Determinism

Sim, AI, shared and data code must be reproducible: use `sim/fixed.ts` and `sim/rng.ts`, never clocks, random, timers or DOM globals. `guardrails.cjs` is the single source of the banned APIs and layer bans; do not restate them. `tests/unit/purityLint.test.ts` and `tests/unit/layerRules.test.ts` check that ESLint and dependency-cruiser enforce them.

## Tests

Layout is `tests/<kind>/`. `tests/projects.ts` defines two vitest projects: `node` for `*.test.ts` files in `tests/{unit,data,integration,golden,perf}` or directly in `tests/`, except `*.dom.test.ts` (a new test directory must be added to the node include in `tests/projects.ts`; the guard fails on a test file no project claims), and `ui` (happy-dom) for `tests/ui/**` and every `*.dom.test.ts`. A test that needs the DOM lives under `tests/ui` or is named `*.dom.test.ts`; never add an environment pragma (`tests/unit/testProjects.test.ts` fails on one and on any test file no project claims). Every project keeps the 5 s default timeout. Fast tier is everything except the globs in `scripts/slow-tests.txt`; `make test-fast`, `make test-slow`, `make test` (both), `make test-changed`. Iterate with `make test ARGS=<file>`. Long gates go through `run_in_background`, not long foreground timeouts.

Golden hashes live in `tests/golden/hashes.json`. `make golden-update` refuses a dirty working tree and refuses to run when `CI` is set; it prints the moved ids and flags `control.*` moves. Merge `origin/main` first, then re-pin in its own commit that says why the hashes moved.

Owner-decision comments say "pending" until the owner answers, never "accepted".
