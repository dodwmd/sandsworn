# Sandsworn

Sandsworn is an original real-time strategy game for the browser. It is set on a desert world where a crystal called glint is harvested under the threat of sandwyrms, and where rival factions fight for control of it. The first milestone is a vertical slice: one playable level with base building, harvesting, combat, a story and a skirmish opponent.

All names, art, audio and story text are original. The original-IP rule is in `.specify/memory/constitution.md` (Principle I) and spec requirement FR-023: no copyrighted or trademarked names, text, art or audio from existing works may be shipped.

## Prerequisites

- Node.js 22, pnpm and jq (the `make overlap` tests use it). `nix-shell` (see `shell.nix`) provides them, plus Blender for asset work. `.envrc` enables direnv; run `direnv allow` once to load it.
- Install dependencies with `make setup`.

## Commands

Run `make help` to list targets. Each target calls a script in `scripts/`.

| Command              | Purpose                                               |
| -------------------- | ----------------------------------------------------- |
| `make setup`         | Install dependencies                                  |
| `make run`           | Start the Vite dev server                             |
| `make test`          | Run unit, data, perf and UI tests                     |
| `make bench`         | Time sim hot paths for 300 units (no assertions)      |
| `make coverage`      | Run tests with coverage thresholds                    |
| `make build`         | Typecheck and produce a production build              |
| `make preview`       | Serve the production build                            |
| `make quality`       | Typecheck, lint, format, deps, dead code, dup         |
| `make clean`         | Remove generated files (see `scripts/clean.sh`)       |
| `make smoke`         | Build, then load the game in headless Chromium        |
| `make overlap`       | List files changed by more than one open pull request |
| `make golden-update` | Re-pin world hashes in `tests/golden/hashes.json`     |
| `make ci`            | Everything CI runs                                    |

World-hash goldens live in `tests/golden/hashes.json`, shaped `{ "<scenario id>": { "<tick>": "<hash>" } }`. Tests read it through `expectGolden` in `tests/golden/golden.ts`; a mismatch names the scenario and shows both tick maps, and a scenario missing from the file fails instead of being written. After a sim change that intentionally moves hashes, run `make golden-update` on a clean tree: it empties the file, re-runs the same tests in update mode, then lists the scenario ids that changed, were added or were removed (flagging any `control.*` id) and prints the diff of the one file. Update mode refuses to run when `CI` is set. If a non-golden assertion fails during the run, the file is left modified: `git checkout tests/golden/hashes.json`. Entries named `control.*` pin a variant with a feature switched off; they should move only when a hashed column or system itself changed. Hash algorithm vectors (the zero-pad digest in `hash.test.ts`) stay inline.

`make overlap` needs the GitHub CLI (`gh`). A renamed file is listed only under its new path. It exits non-zero when gh truncates the PR list or a PR's file list (gh returns at most 100 files per PR).

## Project layout

- `src/sim`: deterministic simulation (terrain, pathfinding, spatial grid, entities, placement, fog, storm, world state, vibration, fixed-point maths, seeded RNG).
- `src/render`: Babylon.js rendering (scene, terrain mesh, camera, picking, fog overlay, unit and structure meshes, placement ghost, render loop).
- `src/ui`: DOM screens and HUD pieces (faction select, sidebar, build menu, minimap, alerts, selection, placement, result screen, audio).
- `src/game`: worker protocol, snapshot interpolation, progress, app state and the client that talks to the sim.
- `src/data`: JSON definitions for factions, levels and story, with the loader, schema and validation.
- `src/ai`, `src/worker`: reserved by the layer rules for the enemy AI and the sim worker; see [plan.md](specs/001-first-level-vertical-slice/plan.md) for what goes there.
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

`make ci` runs `scripts/ci.sh`: `make quality`, then `make coverage`, then `make build`.

`make quality` (`scripts/quality.sh`) runs, in order:

1. `make typecheck`: `tsc --noEmit`.
2. `make lint`: ESLint with strict type-checked rules and sonarjs. Limits: cyclomatic complexity 10, cognitive complexity 15, 60 lines per function, 300 lines per file, depth 3, 4 parameters, 3 nested callbacks, one class per file. Tests are exempt from the function length, callback nesting and duplicate string rules. `src/sim` and `src/ai` also forbid `window`, `document`, `localStorage`, `Math.random`, `Date.now`, `performance.now` and imports of Babylon, render, UI or game code.
3. `make format-check`: Prettier check (`make format` rewrites).
4. `make deps`: dependency-cruiser over `src` and `tests` (see Layer map).
5. `make dead`: knip dead code and unused dependency check. Entry points are `src/main.ts`, `tests/**/*.test.ts` and `tests/perf/**/*.bench.ts`.
6. `make dup`: jscpd over `src` with a 3 percent threshold, minimum 8 lines and 70 tokens.

`make coverage` runs Vitest with v8 coverage over `src/sim`, `src/ai`, `src/data`, `src/shared`, `src/game` and the `.ts` files in `src/ui`. Thresholds: lines 85, functions 85, statements 85, branches 80.

`make build` typechecks and runs the Vite production build.

## Performance

`make bench` builds a seeded scenario (300 units on a 96x96 grid) and prints milliseconds per operation for a spatial hash rebuild with a radius query per unit, 300 `findPath` calls and a vibration update for 300 sources. It asserts no timings. The scenario lives in `tests/perf/scenario.ts` and its determinism is covered by `tests/perf/scenario.test.ts` in `make test`. This is the sim half of the 60 fps gate; frame rate is measured separately.

## Determinism rule

The simulation is designed around a fixed 20 Hz tick and must be reproducible. It is designed to run in a web worker (planned as `src/worker`, see plan.md). It uses a seeded RNG and fixed-point arithmetic, never `Math.random`, wall-clock time or floating-point state. Sim and AI code never imports render, UI, game, worker, Babylon or DOM code. The dependency-cruiser layer rules enforce this in `make ci`.

## Content as data

Factions, units, structures, levels and story text are defined, or will be, in data files, separate from game logic (FR-021).

## Contributing

Agent workflow and CI are described in [CLAUDE.md](CLAUDE.md). Lint rules and coverage thresholds are never disabled or loosened; fix the code instead.
