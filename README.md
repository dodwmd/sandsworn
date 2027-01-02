# Sandsworn

Sandsworn is an original real-time strategy game for the browser. It is set on a desert world where a crystal called glint is harvested under the threat of sandwyrms, and where rival factions fight for control of it. The first milestone is a vertical slice: one playable level with base building, harvesting, combat, a story and a skirmish opponent.

All names, art, audio and story text are original. The original-IP rule is in `.specify/memory/constitution.md` (Principle I) and spec requirement FR-023: no copyrighted or trademarked names, text, art or audio from existing works may be shipped.

## Prerequisites

- Node.js 22, pnpm, jq (the `make overlap` tests use it), util-linux (`setsid`, `flock`), procps (`ps`), systemd (`systemd-run`, `systemctl`) and the GitHub CLI (`gh`). `nix-shell` (see `shell.nix`) provides them, plus Blender for asset work. `.envrc` enables direnv; run `direnv allow` once to load it.
- Install dependencies with `make setup`.

## Commands

Run `make help` to list targets. Each target calls a script in `scripts/`.

| Command              | Purpose                                                                              |
| -------------------- | ------------------------------------------------------------------------------------ |
| `make setup`         | Install dependencies                                                                 |
| `make run`           | Start the Vite dev server                                                            |
| `make test`          | Run the whole suite (fast and slow tier)                                             |
| `make test-fast`     | Fast tier only, about a third of the time of `make test`                             |
| `make test-slow`     | Slow tier only; tiers are listed in `scripts/slow-tests.txt`                         |
| `make test-changed`  | Tests affected by changes since the merge-base with origin/main; takes a vitest slot |
| `make watch`         | Vitest watch on the same affected tests; holds one machine-wide watch slot           |
| `make lint-changed`  | ESLint on the changed `.ts`/`.js`/`.mjs`/`.cjs` files; full lint stays in CI         |
| `make bench`         | Time sim hot paths for 300 units (no assertions)                                     |
| `make coverage`      | Run both tiers with coverage thresholds                                              |
| `make build`         | Typecheck and produce a production build                                             |
| `make bundle`        | Production build only, stamped for smoke                                             |
| `make preview`       | Serve the production build                                                           |
| `make quality`       | Typecheck, lint, format, deps, dead code, dup                                        |
| `make clean`         | Remove generated files (see `scripts/clean.sh`)                                      |
| `make package`       | Build and zip `dist` as `release/sandsworn-<version>.zip`                            |
| `make smoke`         | Build if stale, then load the game in headless Chromium                              |
| `make overlap`       | List files changed by more than one open pull request                                |
| `make golden-update` | Re-pin world hashes in `tests/golden/hashes.json`                                    |
| `make ci`            | Everything CI runs                                                                   |

World-hash goldens live in `tests/golden/hashes.json`, shaped `{ "<scenario id>": { "<tick>": "<hash>" } }`. Tests read it through `expectGolden` in `tests/golden/golden.ts`; a mismatch names the scenario and shows both tick maps, and a scenario missing from the file fails instead of being written. After a sim change that intentionally moves hashes, run `make golden-update` on a clean tree: it empties the file, re-runs the same tests in update mode, then lists the scenario ids that changed, were added or were removed (flagging any `control.*` id) and prints the diff of the one file. It refuses to run when `CI` is set, and if the run fails or is interrupted it restores the file with `git checkout`. Entries named `control.*` pin a variant with a feature switched off; they should move only when a hashed column or system itself changed. Hash algorithm vectors (the zero-pad digest in `hash.test.ts`) stay inline.

`make overlap` needs the GitHub CLI (`gh`). A renamed file is listed only under its new path. It exits non-zero when gh truncates the PR list or a PR's file list (gh returns at most 100 files per PR).

Every `make` target runs through `scripts/run-target.sh`, which bounds memory:

- `SANDSWORN_NODE_HEAP_MB` (default 3072) caps the V8 heap of every node process through `NODE_OPTIONS`. A `NODE_OPTIONS` of your own comes after it and wins. Vitest and bench workers use 1024 MB (`tests/workerHeap.ts`).
- `SANDSWORN_MEMORY_MAX` (default `8G`, `off` to disable) is a hard ceiling for the whole target, typed arrays included. It applies outside CI when a systemd user manager is available; otherwise the target says once that it runs without it. A target killed at the ceiling says so and names the variable. When the target ends, is interrupted or the terminal hangs up, anything it left running is stopped.
- `pnpm <script>`, `pnpm exec` and `npx` bypass both. To cap the heap there too, add `export NODE_OPTIONS=--max-old-space-size=3072` to your shell or `.envrc`.

## How to play

Run it from source:

1. `make setup` once, then `make run`. The game opens at http://127.0.0.1:5173/ (the Vite default).
2. To reach it from another machine, set `HOST` and `PORT` for the production preview: `HOST=0.0.0.0 PORT=8080 make build preview`. `make preview` serves the built game and reads the same two variables; the default is 127.0.0.1:4173.
3. On NixOS the firewall blocks inbound connections by default. When another machine cannot connect, open the port for the session (for example `sudo iptables -I nixos-fw -p tcp --dport 8080 -j ACCEPT`) or add it to `networking.firewall.allowedTCPPorts`.

Play the published build, with nothing to install:

- Release zip: each tagged release on the GitHub Releases page carries `sandsworn-<version>.zip`. Unzip it and serve the folder with any static file server, for example `python3 -m http.server --directory sandsworn-<version> 8080`. Opening `index.html` straight from disk does not work, because browsers refuse to start the simulation worker from a `file://` address.
- GitHub Pages: the build of the last release tag, or of the last manual deploy from `main`, is published at `https://<owner>.github.io/sandsworn/`, where `<owner>` is the account or organisation that owns the repository. The page exists only after Pages has been enabled for the repository and a release has been published. All asset paths in the build are relative, so it works from that sub-path as well as from a server root.

In the battle, press `H` for the controls overlay.

## Releasing

Pushing a tag such as `v0.1.0` runs `.github/workflows/release.yml`: it checks that the tagged commit is on `main`, calls the CI workflow, builds with `make package`, attaches `sandsworn-<version>.zip` to a GitHub Release with generated notes, and deploys the same `dist` to GitHub Pages. The tag must equal `v` plus the `version` in `package.json`; otherwise packaging fails. Run the workflow by hand (`workflow_dispatch`) from `main` to redeploy Pages from the current head without creating a release; from any other branch every job is skipped. The zip is reproducible: the same `dist` always yields the same bytes. Third-party actions are referenced by major version tag, as in `ci.yml`.

One-time repository setup, done by the owner in the GitHub settings:

1. Settings, Pages, Build and deployment, Source: "GitHub Actions". This also creates the `github-pages` environment.
2. Settings, Environments, `github-pages`, "Deployment branches and tags": choose "Selected branches and tags", then "Add deployment branch or tag rule" twice: type Branch with name pattern `main`, and type Tag with name pattern `v*`. Without the tag rule the Pages job is rejected after the Release has already been published.
3. Settings, Rules, Rulesets, New ruleset, New tag ruleset. Name it, set Enforcement status to "Active" (a new ruleset starts as "Disabled"), add the target pattern `v*`, enable "Restrict creations" (plus "Restrict deletions" and "Restrict updates"), and add the "Repository admin" role to the bypass list, so only admins can create a release tag. Confirm with the read-only `gh api repos/<owner>/<repo>/rulesets`, which must list the ruleset with `"enforcement": "active"`.

## Project layout

- `src/sim`: deterministic simulation (terrain, pathfinding, spatial grid, entities, placement, fog, storm, world state, vibration, fixed-point maths, seeded RNG).
- `src/render`: Babylon.js rendering (scene, terrain mesh, camera, picking, fog overlay, unit and structure meshes, placement ghost, render loop).
- `src/ui`: DOM screens and HUD pieces (faction select, sidebar, build menu, minimap, alerts, selection, placement, result screen, audio).
- `src/game`: worker protocol, snapshot interpolation, progress, app state and the client that talks to the sim.
- `src/data`: JSON definitions for factions, levels and story, with the loader, schema and validation.
- `src/ai`: pure enemy planners; `src/worker`: runs the sim and the AI off the main thread. The directories `src/sim`, `src/ai`, `src/game`, `src/ui` and `src/data` each have a short `README.md` on what belongs there.
- `src/main.ts`: entry point.
- `assets/`: Blender sources and the [asset pipeline](assets/README.md).
- `tests/`: unit, data, perf and UI tests (Vitest). `tests/ui/controls.md` lists manual control smoke steps.
- `specs/`: Spec Kit specification, plan and tasks. Task status is in [specs/001-first-level-vertical-slice/tasks.md](specs/001-first-level-vertical-slice/tasks.md). Planned directories are listed in [plan.md](specs/001-first-level-vertical-slice/plan.md).

## Layer map

Rules come from `.dependency-cruiser.cjs` and are checked by `make deps`. A layer may import anything its row does not forbid.

| Layer        | Must not import                                                       |
| ------------ | --------------------------------------------------------------------- |
| `src/sim`    | `src/render`, `src/ui`, `src/game`, `src/worker`, `@babylonjs`        |
| `src/ai`     | `src/render`, `src/ui`, `src/game`, `src/worker`, `@babylonjs`        |
| `src/data`   | `src/render`, `src/ui`, `src/game`, `src/worker`, `src/sim`, `src/ai` |
| `src/render` | `src/sim`, `src/ai`, `src/worker`                                     |
| `src/ui`     | `src/sim`, `src/ai`, `src/worker`                                     |
| `src/game`   | no layer rule beyond the ones below                                   |

Circular imports are an error everywhere. Orphan modules produce a warning (`.d.ts` files and `main.ts` are exempt).

## Quality gates

`make ci` runs `scripts/ci.sh`, the same checks as `.github/workflows/ci.yml`: `make quality` (the one `tsc` run), `make coverage`, `make bundle` (the one `vite build`) and `make smoke`, which serves that bundle. Smoke runs last and alone because headless Chromium loads the machine; it queues for a machine-wide slot (`SANDSWORN_SMOKE_SLOTS`) and needs Chromium on the machine (`CHROMIUM`). In the workflow the build job uploads `dist` and `dist.source-hash`, and the smoke job downloads them and fails, instead of rebuilding, when they are missing or do not match the sources. A local `make smoke` builds when `dist` is missing or stale.

`make quality` (`scripts/quality.sh`) runs, in order:

1. `make typecheck`: `tsc --noEmit`.
2. `make lint`: ESLint with strict type-checked rules and sonarjs. Limits: cyclomatic complexity 10, cognitive complexity 15, 60 lines per function, 300 lines per file, depth 3, 4 parameters, 3 nested callbacks, one class per file. Tests are exempt from the function length, callback nesting and duplicate string rules. `src/sim` and `src/ai` also forbid `window`, `document`, `localStorage`, `Math.random`, `Date.now`, `performance.now` and imports of Babylon, render, UI or game code.
3. `make format-check`: Prettier check (`make format` rewrites).
4. `make deps`: dependency-cruiser over `src` and `tests` (see Layer map).
5. `make dead`: knip dead code and unused dependency check. Entry points are `src/main.ts`, `tests/**/*.test.ts` and `tests/perf/**/*.bench.ts`.
6. `make dup`: jscpd over `src` with a 3 percent threshold, minimum 8 lines and 70 tokens.

`make coverage` runs Vitest with v8 coverage over `src/sim`, `src/ai`, `src/data`, `src/shared`, `src/game` and the `.ts` files in `src/ui`. Thresholds: lines 85, functions 85, statements 85, branches 80.

`make build` typechecks and runs the Vite production build. `make bundle` runs only the Vite build and writes `dist.source-hash`, the hash of the sources it read (`scripts/source-hash.sh`). `make smoke` needs `TMPDIR` of at most 51 characters (a Chromium limit) and exits with an error otherwise.

## Performance

`make bench` builds a seeded scenario (300 units on a 96x96 grid) and prints milliseconds per operation for a spatial hash rebuild with a radius query per unit, 300 `findPath` calls and a vibration update for 300 sources. It asserts no timings. The scenario lives in `tests/perf/scenario.ts` and its determinism is covered by `tests/perf/scenario.test.ts` in `make test`. This is the sim half of the 60 fps gate; frame rate is measured separately.

## Determinism rule

The simulation is designed around a fixed 20 Hz tick and must be reproducible. It is designed to run in a web worker (planned as `src/worker`, see plan.md). It uses a seeded RNG and fixed-point arithmetic, never `Math.random`, wall-clock time or floating-point state. Sim and AI code never imports render, UI, game, worker, Babylon or DOM code. The dependency-cruiser layer rules enforce this in `make ci`.

## Content as data

Factions, units, structures, levels and story text are defined, or will be, in data files, separate from game logic (FR-021).

## Contributing

Agent workflow and CI are described in [CLAUDE.md](CLAUDE.md). Lint rules and coverage thresholds are never disabled or loosened; fix the code instead.
