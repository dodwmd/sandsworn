---
name: "add-unit"
description: "Add a unit type to the bundled game data: units.json, the producing structure, the faction roster, mesh kind and the data tests that pin them. Use when an issue adds a unit."
---

# Add a unit

Content recipe for collections in CLAUDE.md. Write the failing `tests/data` case first.

1. `src/data/units.json`: APPEND the entry at the end. Def indexes follow file order, so an insert in the middle moves golden hashes. Shape it like its neighbours (`id`, `name`, `class`, `cost`, `buildTime`, `hp`, `armour`, `speed`, `sight`, `weapon`, `producedBy`, `mesh`); `src/data/schema.ts` defines it. `mesh` must be one of `UNIT_MESH_KINDS` in `src/data/meshKinds.ts`; a new kind also needs a mesh in `src/render/meshes.ts`.
2. `src/data/structures.json`: add the id to the `produces` array of every structure named in `producedBy`. Both lists must agree.
3. `src/data/factions.json`: add the id to `units` of each faction that fields it.
4. `tests/data/roster.ts`: add the id to `SHARED_UNITS`, `WILD_UNITS` or the faction's `UNIQUE_IDS`. `tests/data/content.test.ts` (shared, house-unique and wild defs; `produces` and `producedBy` agree) and `tests/data/factions.test.ts` (shared roles plus own unique ids) pin these lists. Add a case for the new unit in `tests/data`.
5. Tests take a def index from `createDefLookup` in `src/sim/defs.ts`, never a literal.
6. `make test ARGS="tests/data/content.test.ts"` and the other data files named above; then `make test-changed`. `loadGameData` in `src/data/loader.ts` reports cross-check problems through its `Report` callback, so a failing load names the bad reference.

A third house cannot be added by data alone: the `opposite` enemy rule needs exactly one other house (`src/data/enemyPlan.ts`, #602). When golden tests move, follow the `golden-update` skill.
