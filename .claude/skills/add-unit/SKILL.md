---
name: "add-unit"
description: "Add a unit type to the bundled game data: units.json, the faction roster, mesh kind and data tests. Use when an issue adds or changes a unit."
---

# Add a unit

Content recipe for collections in CLAUDE.md. Write the failing `tests/data` case first.

1. `src/data/units.json`: add the entry, shaped like its neighbours (`id`, `name`, `class`, `cost`, `buildTime`, `hp`, `armour`, `speed`, `sight`, `weapon`, `producedBy`, `mesh`). `src/data/schema.ts` defines the shape. `mesh` must be one of `UNIT_MESH_KINDS` in `src/data/meshKinds.ts`; a new kind also needs a mesh in `src/render/meshes.ts`.
2. `src/data/factions.json`: list the id under `units` of each faction that fields it. `producedBy` must name a structure in `src/data/structures.json`.
3. Tests: add cases under `tests/data` (`roster.ts`, `balance.test.ts` and `factions.test.ts` pin rosters and balance) and update every count or list they pin.
4. Never hard-code a def index in a test: get it from `createDefLookup` in `src/sim/defs.ts`.
5. `make test ARGS="tests/data/<file>.test.ts"`. `loadGameData` in `src/data/loader.ts` reports cross-check problems through its `Report` callback, so a failing load names the bad reference.

A new unit changes sim behaviour only where a level or the AI uses it. When a golden test moves, use the `golden-update` skill; never edit `tests/golden/hashes.json`.
