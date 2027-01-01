# Implementation Plan: First Level Vertical Slice

**Branch**: `001-first-level-vertical-slice` | **Date**: 2026-12-26 | **Spec**: [spec.md](./spec.md)

## Summary

Build a browser 3D RTS vertical slice: faction select (Meridian Combine, Tessarine Clans), briefing,
one full battle, debrief. A deterministic simulation runs in a web worker at 20 ticks/s using
integer/fixed-point maths and flat typed-array entity storage. The main thread sends commands and
receives snapshots; Babylon.js renders instanced placeholder meshes from an RTS camera and
interpolates between snapshots. The enemy AI issues commands through the same queue as the player.
All balance and content is JSON validated by Zod. Target: 60 fps with 300 units.

## Technical Context

**Language/Version**: TypeScript (strict), Node 22 for tooling

**Primary Dependencies**: `@babylonjs/core`, `@babylonjs/loaders` (glTF/GLB), `zod`, `vite`

**Storage**: `localStorage` for campaign progress only

**Testing**: Vitest headless (unit, integration, replay-hash); Playwright MCP for UI smoke

**Target Platform**: Desktop browsers with WebGL2, no backend

**Project Type**: Single web application with a sim worker

**Performance Goals**: 60 fps with 300 units on screen; sim step well under 50 ms at 20 Hz

**Constraints**: Fixed-point sim (Q16.16-style ints), no floats in sim state, seeded PRNG, no wall clock; sim never reads renderer

**Scale/Scope**: One 96x96 tile map, 2 factions, 1 enemy AI, up to ~600 entities

## Constitution Check

| Principle | Status | How the plan satisfies it |
|-----------|--------|---------------------------|
| I. Original IP | Pass | Original names (Karzeth, Meridian Combine, Tessarine Clans, glint, sandwyrm, lifter) |
| II. Data-driven | Pass | `src/data/*.json` + Zod schemas; sim reads definitions by id |
| III. Deterministic sim | Pass | Worker sim, 20 Hz, fixed-point ints, seeded PRNG, snapshot-only boundary, replay-hash test |
| IV. Test-first | Pass | Sim tasks are test-then-implement; replay-hash test |
| V. Asymmetric factions | Pass | Meridian vs Tessarine rosters in data |
| VI. Vertical slice first | Pass | Single level; all work serves it |
| VII. Performance budget | Pass | Typed-array ECS, spatial grid, instancing, baked vertex animation; perf task gates done |
| VIII. Simplicity & open tooling | Pass | Babylon.js only runtime 3D dep; GLB pipeline; `shell.nix` |

No violations. Complexity tracking not needed.

## Project Structure

### Documentation (this feature)

```text
specs/001-first-level-vertical-slice/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── commands.md          # player/AI command contract
│   ├── data-files.md        # JSON content contract
│   └── sim-api.md           # sim <-> render/ui boundary
└── tasks.md                 # created by /speckit-tasks
```

### Source Code (repository root)

```text
src/
├── sim/            # pure deterministic simulation (no DOM/Babylon)
│   ├── fixed.ts rng.ts world.ts(typed arrays) tick.ts commands.ts hash.ts
│   ├── terrain.ts fog.ts spatial.ts pathfinding.ts avoidance.ts
│   ├── economy.ts production.ts placement.ts power.ts combat.ts orders.ts
│   ├── wyrm.ts vibration.ts lifter.ts storm.ts victory.ts
├── shared/         # import-free constants and checks shared by sim, data, render and ui (fog state codes, the def-id pattern and `isDefId`)
├── ai/             # enemy AI (reads snapshot, emits commands)
├── worker/         # sim.worker.ts: owns World, 20 Hz loop, message protocol (commands in, snapshots out)
├── data/           # factions.json units.json structures.json levels/*.json story/*.json schema.ts loader.ts
├── render/         # Babylon scene, instanced meshes, vertex-animated infantry, camera, picking, fog overlay
├── ui/             # screens, sidebar, minimap, HUD (HTML/CSS)
├── game/           # app state machine, worker client, interpolation, campaign progress
└── main.ts
tests/
├── unit/  integration/ (incl. replay)  data/
public/models/      # GLB assets
assets/             # Blender sources + README
```

**Structure Decision**: Single Vite project. The `sim` and `ai` logic directories are forbidden from
importing `render`, `ui`, `game`, `worker` or Babylon (enforced by dependency-cruiser and the ESLint purity block, run by `make deps` and `make lint` and checked by purityLint.test.ts and layerRules.test.ts). The `shared` directory holds
import-free constants and checks (fog state codes, `isDefId`; the data schema and the sim validate ids with the same pattern) and is held to the same purity rules as the sim, under the `shared-is-neutral` rule
(no layer or Babylon imports). `ai` also may not import `sim` (rule `ai-does-not-import-sim`): it consumes snapshots and emits commands. `worker` is held to a purity block that bans render, ui and Babylon imports, DOM globals, `Math.random` and `Date.now`; it may import `sim` and the `game` protocol and use an injected `performance.now` clock.
`sim`, `ai`, `shared` and `data` also ban the ambient globals `navigator`, `fetch`, `crypto`, `setTimeout`, `setInterval`, `requestAnimationFrame`, `globalThis` and `self`, and wall-clock `Date` (`new Date()` without arguments, `Date()`); `data` additionally may not import `sim` or `ai` (ESLint block plus `data-is-pure`, which also bans Babylon). Import bans match barrel imports such as `../game`. `render` may not import `ui` or `game` (`render-is-below-ui-and-game`) and `game` may not import `ai` (`game-does-not-import-ai`). Layer lists and banned globals live in `guardrails.cjs`, which both ESLint and dependency-cruiser read.
