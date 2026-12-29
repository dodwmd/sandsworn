# Research: First Level Vertical Slice

## R1. Rendering and engine
- **Decision**: Babylon.js core with an overhead perspective camera (fixed tilt, pan/zoom/rotate), thin-instance or merged meshes for tiles, simple procedural meshes for units/structures.
- **Rationale**: User choice; strong WebGL2 support, built-in picking, glTF loaders for later Blender assets.
- **Alternatives**: Three.js, PlayCanvas (not chosen by user).

## R2. UI
- **Decision**: Plain HTML/CSS overlay for menus, sidebar, HUD and minimap (2D canvas), not Babylon GUI.
- **Rationale**: Easier to build, style, test with Playwright, and accessible; keeps GPU scene simple.
- **Alternatives**: `@babylonjs/gui` (heavier for text-rich screens).

## R0. Brief reconciliation
- **Decision**: Merge the user's second brief (Meridian/Tessarine, glint, glass storms, fog of war, worker sim) with the original (sandworms, concrete, lifters, story, 2 playable factions). Brief's tech constraints are adopted wholesale.

## R3a. Fixed-point and typed arrays
- **Decision**: Positions/speeds are int32 fixed-point (16 fractional bits) in `Int32Array`s; entity ids index flat arrays (`x,y,hp,owner,def,order,...`) with a free list and generation counter. Division/multiplication via integer helpers (`fmul`, `fdiv` using BigInt-free 32-bit-safe splits or `Math.imul`-safe ranges). Distances compare squared values to avoid sqrt; where needed an integer sqrt.
- **Alternatives**: Float64 (non-portable), object-per-unit (GC/perf).

## R3b. Worker protocol
- **Decision**: Worker receives `{type:'commands', tick, cmds[]}` and posts `{type:'snapshot', tick, buffers}` with transferable typed-array copies each tick; main thread keeps the last two for interpolation. Headless tests drive the same `Sim` class directly, without a worker.

## R3c. Spatial queries and avoidance
- **Decision**: Uniform spatial hash grid (cell = 4 tiles) rebuilt per tick for range/target queries; local avoidance by simple separation push in fixed-point; flow fields considered if A* costs exceed budget.

## R3d. Fog of war and storms
- **Decision**: Per-player visibility `Uint8Array` (0 hidden, 1 explored, 2 visible) updated from unit sight; AI obeys it. Storms are scheduled fronts (line moving at fixed speed with a width); exposed = not safe terrain and no structure within 2 tiles.

## R3. Determinism
- **Decision**: Fixed 20 Hz tick, mulberry32 seeded PRNG, entity ids from a counter, iteration in id order, positions stored as tile-based floats updated with plain arithmetic; no `Math.random`/`Date`. Determinism test hashes world state after N ticks.
- **Rationale**: Constitution III. JS doubles are deterministic across runs on the same platform, which suffices for replay tests; cross-platform lockstep is out of scope (single-player).
- **Alternatives**: Fixed-point integers (more complex, unneeded).

## R4. Pathfinding
- **Decision**: A* on the 8-connected tile grid with per-unit-class passability (ground, infantry, air ignores), path cache and re-path on blockage; tie-breaking by index for determinism.
- **Alternatives**: Flow fields (better for large groups; revisit if 100-unit target is missed).

## R5. Sandwyrm model
- **Decision**: Wyrm entity roams sand tiles toward a target chosen as the strongest "vibration" source within range. Vibration is emitted by moving ground units on sand, harvesting, and firing weapons, decays over ticks. Wyrm states: idle, roam, hunt; a wyrm within devour range of a unit on sand devours it and then submerges (issue #300): it leaves the world for a data-driven delay and resurfaces on the far side of the map, so one wyrm cannot eat a whole economy. A warning event fires when a wyrm hunts within warning range of player assets. Wyrms cannot enter rock/concrete tiles. Units on rock are never targets.
- **Rationale**: Gives spec FR-011..013, readable and fair, tunable via data.

## R6. Concrete and placement
- **Decision**: Tile has terrain (sand, rock, glint-sand) and `slab` flag. Slab placeable on rock only, costs supplies, 1x1 tiles. A structure's footprint must be all slab tiles and unoccupied. Construction yard starts with slabs under it.

## R7. Economy
- **Decision**: Glint quantity per tile; harvester capacity, mine rate, drive to nearest refinery, unload converts at a data ratio to supplies. Power: structures produce/consume power; low power halves production speed.
- **Alternatives**: No power system (simpler); kept because the spec calls for a power structure and it gives base-planning depth.

## R8. Enemy AI
- **Decision**: Scripted build-order state machine per level (data-defined order and attack wave sizes), issuing commands through the same queue as the player; harvester management; wave attack toward the player's nearest structure.

## R9. Data validation and content
- **Decision**: Zod schemas, JSON files loaded via Vite import; cross-reference checks (ids exist, house rosters valid) in a loader test.

## R10. Persistence
- **Decision**: `localStorage` key for campaign progress (completed levels, houses), versioned schema.

## R11. Asset pipeline
- **Decision**: Blender (.blend in `assets/src/`) exports GLB to `public/models/`; render layer prefers GLB by id and falls back to procedural placeholder mesh. Documented in `assets/README.md`.

## R12. Tooling
- **Decision**: `shell.nix` + direnv; Vitest; `tsc --noEmit` for type-checking; Playwright MCP for manual UI smoke checks.
