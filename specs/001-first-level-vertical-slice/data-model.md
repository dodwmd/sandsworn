# Data Model

All definitions live in JSON (Zod-validated); runtime state lives in the sim `World`.

## Definitions (static)

- **FactionDef**: `id`, `name`, `description`, `playStyle`, `color`, `structures: id[]`, `units: id[]`, `modifiers` (e.g. build speed, harvest rate), `specialAbility?`.
- **StructureDef**: `id`, `name`, `footprint {w,h}` (each side 1 to `MAX_FOOTPRINT_SIDE`, 32), `cost`, `buildTime`, `hp`, `armour` (`light|heavy|fortified`), `sight`, `power` (+produce / -consume), `requires: id[]`, `function` (`yard|power|refinery|barracks|factory|airpad|turret|special`), `produces: unitId[]`, `weapon?`, `factionOnly?`, `mesh?` (render key, one of `STRUCTURE_MESH_KINDS` in `src/data/meshKinds.ts`).
- **UnitDef**: `id`, `name`, `class` (`infantry|vehicle|harvester|air|worm`), `cost`, `buildTime`, `hp`, `armour`, `speed`, `sight`, `weapon?`, `harvest? {capacity, rate}`, `lift? {capacity}`, `wyrm? {roamSpeed, huntSpeed, huntRange, devourRange, roamRadius, devourCooldown}` (present iff `class` is `worm`), `producedBy`, `mesh?` (render key, one of `UNIT_MESH_KINDS` in `src/data/meshKinds.ts`).
- **WeaponDef**: `damage` (1 to `MAX_WEAPON_DAMAGE`, 1,000,000, so one scaled hit fits an Int32Array slot; the per-tick sum on one target is clamped to `MAX_HP`), `damageType` (`small-arms|armour-piercing|explosive`), `range` (1 to `MAX_WEAPON_RANGE`, 100,000 thousandths of a tile), `cooldown` (1 to `MAX_WEAPON_COOLDOWN`, 100,000 ticks), `targets: (ground|air|structure)[]` (non-empty, no duplicates; a weapon may list several).
- **DamageMultipliers** (`src/data/damageMultipliers.json`): `damageType -> armour -> per-mille multiplier`, exhaustive; shared by all factions, so it is not a field of any def.
- **LevelDef**: `id`, `name`, `map {width,height,rows|generator+seed}` (each side 1 to `MAX_MAP_SIDE`, 1024, so every fixed-point position and query box stays below 2^31; rows are strings of `.` sand, `#` rock, `g` glint, expanded by the schema to `tiles`), `playerStart {x,y}`, `startingSupplies`, `startingSlabs [{x,y,w,h}]` (on rock; laid by `createLevelWorld`; `playerStart` and `enemy.start` are the top-left tile of each house's starting yard, which must lie on a slab), `storms` (`StormDef[]`: `warnTicks`, `startTick`, `durationTicks` (each up to 1,000,000 ticks), `dir` (heading in whole degrees, 0 east, 90 south), `speed` (up to 10000 thousandths of a tile per tick), `width` (up to 1000 tiles), `damage` (up to `MAX_HP`)), `enemy {faction (a house id or "opposite"), start, buildOrder, waves, waveGraceTicks?}` (`buildOrder` and each wave's `units` are an id list shared by every house or an object keyed by house id), `glintFields` (`radius` is a Chebyshev square), `wyrms {count, spawn, params {warningRange}}` (`warningRange` required, 1000 to 100000 thousandths of a tile), `winCondition` (`destroy-all-enemy-structures`), `loseCondition` (`lose-all-player-structures`), `storyRefs`. Ticks run at 20 per second (`TICKS_PER_SECOND`, `src/shared/tickRate.ts`).
- **StoryBeat**: `id`, `levelId`, `factionId`, `kind` (`briefing|debrief-win|debrief-lose`), `title`, `paragraphs[]`, `speaker?`.

## Runtime state (sim; stored as flat typed arrays, fixed-point ints)

- **World**: `tick`, `rngState`, `grid` (tiles), `store` (EntityStore: entities and id allocation), `players[]`, `events[]`, `production`, `vibration`, `battle`.
- **World.battle**: `outcome` (`Running|Victory|Defeat`, terminal once left) and `seen` (one byte per player, set when a structure first spawns for it); both are in `hashWorld`. Player ids are their index in `players`.
- **World.production**: `items[]` (queue items in queue order), `nextItemId`, `rally` (map of producer entity id to a tile and the producer's generation). An item holds `id`, `player`, `producerId` (an entity id, or -1 for the player's structure queue), `producerGen` (the producer's `store.gen` when queued), `index` (a `def` index), `cost`, `total`, `hp`, `buildSpeed`, `progress`, `spent`, `ready`. An item or rally point whose producer is dead or has a different generation is orphaned: each tick it is dropped and the amount spent is refunded (clamped to the supply ceiling). Hashing `production` (items in array order, `nextItemId`, rally sorted by producer id, never map order) is part of the world hash (`hashWorld`).
- **Tile**: `terrain` (`sand|rock|glint`), `glint` amount, `slab: boolean`, `occupant?`.
- **Map orientation (north-up)**: north is the top of the screen in every view. Cell column `x` grows east (right) and row `y` grows south (down); row 0 is the northern edge. Render maps cell `(x, y)` to world `(x, z = y)` in a right-handed scene whose default camera looks toward -z, so W pans toward row 0. The minimap draws row `y` at pixel row `y`, and the storm compass names the side a front approaches from (`unitDirection` `y > 0` travels south and is announced from `N`). Pinned by `tests/unit/northConvention.test.ts` (issue #94).
- **Player**: `id`, `factionId`, `supplies`, `powerProduced`, `powerUsed`, `isAI`. `supplies` is an int32 and credits saturate at `0x7fffffff`.
- **Structure/Unit entity**: `id`, `def`, `owner`, `x,y`, `hp`, `order`, `path`, `cooldown`, `cargo?`, `carriedBy?`.
  - `x,y` are 16.16 fixed-point tile coordinates of the entity's top-left tile: write `fromInt(tile)`, read `toInt(store.x[id])` (`src/sim/fixed.ts`). Rally points and command `x`,`y` are whole tiles.
  - `def` is an index into one table built by `createDefLookup` (`src/sim/defs.ts`): every structure in `structures.json` order first (0 to S-1), then every unit in `units.json` order (S to S+U-1). `structureAt(index)` and `unitAt(index)` answer for their own range only; `structure(id).index` and `unit(id).index` give the index. Every system (production, movement, economy) uses this one lookup; no system may number definitions another way.
- **Wyrm entity**: `id`, `x,y`, `state` (`roam|hunt|surface|submerge`), `targetId?`, `timer`. The `timer` column is currently the `wyrmWarning` latch (0 silent, 1 warned); a later surface/submerge timer (research R5) needs its own column. `cooldown` holds the devour cooldown in ticks.
- **Vibration map**: per-tile intensity with decay; a hashed `World` field (`world.vibration`), written each tick by the emitter system (moving ground units on sand add `rules.moveVibration`).
- **Storm**: `StormSchedule` in `src/sim/storm.ts` (`startTick`, `warningTicks`, `durationTicks`, `unitDirection`, `speed`, `startOffset`, `width`, `damagePerTick`).
- **Visibility**: per-player `Uint8Array` (0 hidden, 1 explored, 2 visible).
- **Event**: tagged union on `type`: `wyrmWarning{x,y}|unitDevoured{id}|unitDied{id}|structureDestroyed{id}|buildComplete{id}|victory{player}|defeat{player}|commandRejected{reason,player}`, consumed by render/UI.
- **Command ids**: fields naming a StructureDef or UnitDef (`structureId`, `unitId` in production commands) carry the string `id` of the definition; fields naming runtime entities carry numeric entity ids (see contracts/commands.md).

## Persistence

- **CampaignProgress**: `{version, completedLevels: {levelId: factionId[]}, lastFaction}` in `localStorage`.

## Key rules / state transitions

- Structure placement: all footprint tiles `slab` and free. Slab placement: tile `terrain=rock`, not slab.
- Production item: `queued -> building -> ready (-> placed | spawned)`; pauses if supplies < remaining cost step. A unit item stays `ready` while no free cell or entity slot exists. Orphaned items (producer dead or replaced) are refunded and dropped.
- Wyrm: `roam -> hunt -> surface -> submerge -> roam`.
- Unit: `idle <-> moving <-> attacking`; harvester: `idle -> toGlint -> mining -> toRefinery -> unloading`.
- Battle: `running -> victory | defeat` (terminal). Damage dealt is `max(1, floor(weapon.damage x multiplier / 1000))` (0 for a zero multiplier); see contracts/sim-api.md for combat rules.

- **level-01 content (issue #55)**: four storms (`dir` 0, 90, 225, 180 at ticks 4200, 9000, 15000, 21000, each warned 600 ticks ahead, 10 to 16 tiles wide, 1 to 3 damage per tick, so a harvester survives one crossing in the open and infantry dies in every storm after the first, tested at 40 exposed ticks per crossing). `wyrms.params.warningRange` is 20000, equal to the wyrm `huntRange` (the data test caps it there). The most warning a straight hunt from the edge of hunt range gives is (warningRange - devourRange) / huntSpeed = (20000 - 1500) / 900 = 20 ticks, up to one second; a longer window needs unit data (huntSpeed or huntRange).
