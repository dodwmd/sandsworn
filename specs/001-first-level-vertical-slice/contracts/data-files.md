# Content File Contract

| File | Schema | Notes |
|------|--------|-------|
| `src/data/factions.json` | `FactionDef[]` | Exactly the factions listed; 2 for the slice |
| `src/data/structures.json` | `StructureDef[]` | Referenced by id from factions |
| `src/data/units.json` | `UnitDef[]` | Includes harvester, lifter, wyrm params |
| `src/data/levels/*.json` | `LevelDef` | One file per level |
| `src/data/story/*.json` | `StoryBeat[]` | One file per level |
| `src/data/rules.json` | `Rules` (`src/data/rules.ts`; `ProductionRules` is a `Pick` of it) | `lowPowerBuildSpeed` (per-mille, 1 to 1000), `queueLimit` and `moveVibration` (1 to 255, equal to the sim `MAX_VIBRATION`); loaded by `loadRules`, separate from `loadGameData` |
| `src/data/damageMultipliers.json` | `DamageMultipliers` (`src/data/damageMultipliers.ts`) | Per-mille multiplier for every `damageType` against every `armour` class (0 to 10,000, exhaustive); loaded by `loadDamageMultipliers`, read through `damageMultiplier` in `src/sim/damage.ts` (throws `RangeError` for an unknown class) |

Rules enforced at load (and by tests): every def id (and every reference to one) matches the shared def-id rule in `src/shared/def-id.ts` (`^[a-z][a-z0-9-]{0,63}$`, the same check the sim applies to commands); unique ids; all referenced ids exist; each faction can
build a refinery, a harvester source, a production structure and a turret; each level has a
reachable glint field and a rock start area; story has a briefing and both debriefs per faction.
Adding a level or faction MUST NOT require edits under `src/sim`.

Production bounds (`src/data/limits.ts`, enforced by the schema): `cost` at most 1,000,000, `buildTime` at most 10,000 ticks, `hp` at least 1 and at most 1,000,000. Faction `buildSpeed` and `unitHealth` modifiers are 1 to 10,000 and `unitCost` is 0 to 10,000 per-mille when present (checked by `createDefLookup`). These keep `cost * progress` an exact integer.

Damage types and armour: every weapon has a `damageType` (`small-arms|armour-piercing|explosive`) and every unit and structure def has an `armour` class (`light|heavy|fortified`); both enums live in `src/data/schema.ts`. The multiplier table is what makes the roster rock-paper-scissors. Neither is world state, so the world hash is unaffected.

Render keys: a unit or structure def has an optional `mesh` naming its placeholder mesh (units: `UNIT_MESH_KINDS`, structures: `STRUCTURE_MESH_KINDS`, both in `src/data/meshKinds.ts`; the schema rejects a key from the other family). The game layer (`createShapeResolver`, `src/game/shapeResolver.ts`) reads it for the snapshot `def` index and rejects a def without one, so every shipped def carries it. It is not world state.

Weapons: `targets` is a non-empty array of `ground|air|structure` without duplicates; a weapon
hits any listed kind. Unit weapons are optional, so the wild sandwyrm has none (the devour rule
in the sim kills). The sandwyrm's unit `speed` is 0: it never moves through the movement system. Its behavior
parameters are the optional unit field `wyrm` (`roamSpeed`, `huntSpeed`, `huntRange`, `devourRange`,
`roamRadius`, all in thousandths of a tile, per tick for the speeds, and `devourCooldown`, `submergeTicks`, required, in ticks, and `respawnMinPlayerDistance`, required, in whole tiles), read by `wyrmTable` in
`src/sim/wyrmParams.ts`. The schema ties it to the class: `wyrm` is present if and only if `class` is
`worm`. Bounds (`src/data/limits.ts`): speeds 1 to 1000 (at most one tile per tick, so a step cannot jump a rock
tile), `huntRange` 1000 to 100,000 (at least one whole tile after rounding down) (the wyrm only hunts the strongest vibration within this Chebyshev
range, rounded down to whole tiles), `devourRange` 0 to 10,000, `roamRadius` 1000 to 100,000 (whole tiles after
rounding down, so at least one), `devourCooldown` 1 to 12000 ticks (after the wyrm resurfaces it cannot devour again until it elapses), `submergeTicks` 1 to 12000 ticks (how long a wyrm that devoured a unit stays submerged before it resurfaces on the far side of the map, issue #300), `respawnMinPlayerDistance` 0 to 1024 whole tiles (`MAX_MAP_SIDE`; the resurfacing tile keeps at least this Chebyshev distance from every player structure). A unit def with a `wyrm` block is a wyrm. Every other unit def is prey except `class` `air`: aircraft hovering over sand are safe (`prey` flag in the `wyrmTable` entry). Level `wyrms.params` holds only `warningRange`, required, an integer from 1000 to 100000 thousandths of a tile.

Wave grace: `enemy.waveGraceTicks` is an optional non-negative integer, in ticks. A wave launches
with whatever is idle once `tick >= wave.tick + waveGraceTicks`. `enemyConfigFromLevel` in
`src/ai/enemyConfig.ts` copies it into `EnemyConfig.graceTicks`, using `DEFAULT_WAVE_GRACE_TICKS` (600)
when absent. `graceOf` in `src/ai/waves.ts` also falls back to that default for an invalid value.

Enemy house: `enemy.faction` is a house id or the literal `opposite`, the house the player did not pick.
The loader skips the faction reference check for the literal and instead requires every house to have an
entry in any per-house `buildOrder` or wave `units` object. `resolveEnemyFaction`, `enemyBuildOrder` and
`enemyWaves` in `src/data/enemyPlan.ts` resolve the house and its lists; `enemyConfigFromLevel` takes the
resolved house as its fourth argument.

Enemy affordability assumption: the enemy starts with the level's `startingSupplies` (decided under #92:
no `enemy.startingSupplies` field) and queues a harvester as soon as its
factory exists. The pre-income prefix of the build order through the emplacement, plus that
harvester, must fit within `startingSupplies` and stay powered. Later entries such as the caravan
post wait for the first harvester load.
