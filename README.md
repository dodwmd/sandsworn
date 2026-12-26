# Sandsworn

Sandsworn is an original real-time strategy game for the browser. It is set on a desert world where a crystal called glint is harvested under the threat of sandwyrms, and where rival factions fight for control of it. The first milestone is a vertical slice: one playable level with base building, harvesting, combat, a story and a skirmish opponent.

All names, art, audio and story text are original. The original-IP rule is in `.specify/memory/constitution.md` (Principle I) and spec requirement FR-023: no copyrighted or trademarked names, text, art or audio from existing works may be shipped.

## Prerequisites

- Node.js 22 and pnpm. `nix-shell` (see `shell.nix`) provides both, plus Blender for asset work. `.envrc` enables direnv; run `direnv allow` once to load it.
- Install dependencies with `make setup`.

## Commands

Run `make help` to list targets. Each target calls a script in `scripts/`.

| Command         | Purpose                                          |
| --------------- | ------------------------------------------------ |
| `make setup`    | Install dependencies                             |
| `make run`      | Start the Vite dev server                        |
| `make test`     | Run unit, data, UI and perf tests                |
| `make bench`    | Time sim hot paths for 300 units (no assertions) |
| `make coverage` | Run tests with coverage thresholds               |
| `make build`    | Typecheck and produce a production build         |
| `make preview`  | Serve the production build                       |
| `make quality`  | Typecheck, lint, format, deps, dead code, dup    |
| `make ci`       | Everything CI runs                               |

## Project layout

- `src/sim`: deterministic simulation (terrain, pathfinding, spatial grid, entities, world state, vibration, fog, storm, placement, fixed-point maths, seeded RNG).
- `src/render`: Babylon.js rendering (terrain, camera, picking, ghost, fog overlay, scene).
- `src/ui`: DOM screens, HUD sidebar, build menu, minimap, alerts and audio cues.
- `src/game`: worker protocol, snapshot interpolation and the client that talks to the sim worker.
- `src/data`: JSON definitions and loader for factions, levels and story.
- `src/ai`: skirmish opponent (planned, not yet present).
- `src/worker`: web worker entry that hosts the sim (planned, not yet present).
- `assets/`: Blender sources and the [asset pipeline](assets/README.md).
- `tests/`: unit, data, UI and perf tests (Vitest).
- `specs/`: Spec Kit specification, plan and tasks for the current feature.

## Performance

`make bench` builds a seeded scenario (300 units on a 96x96 grid) and prints milliseconds per operation for a spatial hash rebuild with a radius query per unit, 300 `findPath` calls and a vibration update for 300 sources. It asserts no timings. The scenario lives in `tests/perf/scenario.ts` and its determinism is covered by `tests/perf/scenario.test.ts` in `make test`. This is the sim half of the 60 fps gate; frame rate is measured separately.

## Determinism rule

The simulation advances on a fixed 20 Hz tick and must be reproducible. It is planned to run in a web worker (not yet present). It uses a seeded RNG and fixed-point arithmetic, never `Math.random`, wall-clock time or floating-point state. Sim and AI code never imports render, UI, game, worker, Babylon or DOM code. The dependency-cruiser layer rules enforce this in `make ci`.

## Content as data

Factions, units, structures, levels and story text are defined in data files, separate from game logic (FR-021). Adding a unit means adding data, not changing sim code.

## Contributing

Agent workflow and CI are described in [CLAUDE.md](CLAUDE.md). Lint rules and coverage thresholds are never disabled or loosened; fix the code instead.
