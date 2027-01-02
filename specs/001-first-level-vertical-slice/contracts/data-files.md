# Content File Contract

| File | Schema | Notes |
|------|--------|-------|
| `src/data/factions.json` | `FactionDef[]` | Exactly the factions listed; 2 for the slice |
| `src/data/structures.json` | `StructureDef[]` | Referenced by id from factions |
| `src/data/units.json` | `UnitDef[]` | Includes harvester, lifter, wyrm params |
| `src/data/levels/*.json` | `LevelDef` | One file per level |
| `src/data/story/*.json` | `StoryBeat[]` | One file per level |
| `src/data/rules.json` | `Rules` (`src/data/rules.ts`; `ProductionRules` is a `Pick` of it) | `lowPowerBuildSpeed` (per-mille, 1 to 1000), `queueLimit`, `orderQueueLimit` (1 to 64, shift-queued legs per unit), `moveVibration` (1 to 255, equal to the sim `MAX_VIBRATION`), `disturbanceTicks` (1 to 12,000), `disturbanceCellSize` (2 to 64 tiles) and `disturbanceRange` (1,000 to 100,000 thousandths of a tile); loaded by `loadRules`, separate from `loadGameData` |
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
`src/sim/wyrm/wyrmParams.ts`. The schema ties it to the class: `wyrm` is present if and only if `class` is
`worm`. Bounds (`src/data/limits.ts`): speeds 1 to 1000 (at most one tile per tick, so a step cannot jump a rock
tile), `huntRange` 1000 to 100,000 (at least one whole tile after rounding down) (the wyrm only hunts the strongest vibration within this Chebyshev
range, rounded down to whole tiles), `devourRange` 0 to 10,000, `roamRadius` 1000 to 100,000 (whole tiles after
rounding down, so at least one), `devourCooldown` 1 to 12000 ticks (after the wyrm resurfaces it cannot devour again until it elapses), `submergeTicks` 1 to 12000 ticks (how long a wyrm that devoured a unit stays submerged before it resurfaces on the far side of the map, issue #300), `respawnMinPlayerDistance` 0 to 1024 whole tiles (`MAX_MAP_SIDE`; the resurfacing tile keeps at least this Chebyshev distance from every player structure). A unit def with a `wyrm` block is a wyrm. Every other unit def is prey except `class` `air`: aircraft hovering over sand are safe (`prey` flag in the `wyrmTable` entry). Level `wyrms.params` holds only `warningRange`, required, an integer from 1000 to 100000 thousandths of a tile.

Wave grace: `enemy.waveGraceTicks` is an optional non-negative integer, in ticks. A wave launches
with whatever is idle once `tick >= wave.tick + waveGraceTicks`. `enemyConfigFromLevel` in
`src/ai/enemyConfig.ts` copies it into `EnemyConfig.graceTicks`, using `DEFAULT_WAVE_GRACE_TICKS` (600)
when absent. `graceOf` in `src/ai/waves.ts` also falls back to that default for an invalid value.

Enemy producers: every unit named in an `enemy.waves[].units` list or in `enemy.surplus.units`, for each house that can be the enemy, must be listed in `produces` by a structure that house owns when the level starts (its yard, `startingStructures.enemy`) or lists in its `enemy.buildOrder`. The loader (`checkEnemyProducers`, `src/data/enemyProducerChecks.ts`) reports `'<unit>' has no producer in the build order or starting structures of '<house>'` otherwise (issue #276). Shipped level-01 lists `meridian-slab-works` in the Meridian order for the bulwark tank.

Enemy surplus (issues #281 and #276; orchestrator decision, owner to confirm): `enemy.surplus` is optional, `{bankThreshold, maxSpareUnits, units}`. `units` is the pool of spare unit types; `maxSpareUnits` is 1 to `MAX_SPARE_UNITS` (64). Rule, in `src/ai/surplus.ts`, evaluated each think once the build order and the next wave's own stock are done: the spare force is the AI's idle and queued units of a pool type, minus the units the next wave still needs. While `supplies - queued remaining cost > bankThreshold` and the spare force holds fewer than `maxSpareUnits`, the AI queues one more unit, choosing the pool type it holds fewest of (ties in list order) that has an affordable producer. Unit orders go to the producer with the shortest queue (`AiSnapshot.pendingUnits[].producerId`). When the idle spare force reaches `maxSpareUnits` and `tick >= ` the earliest wave tick, it attack-moves as its own wave, so wave sizes follow income and the bank cannot pile up while a producer is free. Level-01 uses `bankThreshold` 1500 and `maxSpareUnits` 10 and gives each house a second barracks and a second factory to spend through.

Enemy restraint (issue #338; orchestrator decision, owner to confirm): `enemy.restraint` is optional. Without it the AI behaves as before: no probe, waves at their authored ticks. With it the AI holds its first wave until the player attacks. Fields: `homeRadius` (whole tiles, 1 to `MAX_RESTRAINT_HOME_RADIUS` 1024; the radius around a seat's own structures that counts as its home), `fallbackTick` (0 to `MAX_RESTRAINT_TICK` 1,000,000), `probe?` `{tick, units}` (`tick` 0 to 1,000,000; `units` a non-empty id list, shared or per house, producible by that house like wave units) and `defence?` `{structure, max}` (`max` 1 to `MAX_RESTRAINT_DEFENCES` 16). Rules, in `src/ai/gate.ts`, `probe.ts`, `defence.ts` and `src/sim/engagement.ts`:

- Probe: at `probe.tick`, while the gate is shut, the AI attack-moves exactly the listed idle units at the player; if one is missing it queues it first (units queued or busy are not counted as ready; a partial probe is never sent). `AiMemory.probe` is a state that only moves forward: not sent, sent (ids with their def ids), left, or failed. On the first think after a launch, a sent unit that is still idle within `homeRadius` of one of the AI's structures (same id and def id) was trapped by its own waiting units: it is recorded as failed and another idle unit is sent, or one is queued; after 3 failed units the AI stops. Any other outcome (the unit busy, away from home or gone) marks the probe as left, and it is never looked at again, so a reused unit id is harmless and a probe that left, is busy or died is not retried. Level-01: one scout buggy at tick 3000.
- Gate: no wave and no spare-force wave launches until contact. Contact is the first AI think where (a) `AiSnapshot.engaged` is set, or (b) `tick >= fallbackTick`. The first contact tick is latched in `AiMemory.contactTick` and never moves. Being seen does not open the gate, and neither does the AI shooting at a scout; a scout that damages AI units outside the player's own home does.
- `engaged` (`World.battle.engaged`, per seat, hashed, `noteEngagement` in `src/sim/engagement.ts`, called by combat for every hit): another real seat dealt damage to a structure or unit of the AI's seat anywhere, except where the damage lands inside the attacker's own home (within `homeRadius`, Chebyshev, of one of the attacker's structures, measured at the victim). So the player attacking AI units or structures at its base or in the field opens the gate, while the probe or AI harvesters being shot at the player's base, and the AI's turrets shooting a scout, do not. Both owners must be real seats and different: neutral wyrms never set it. `homeRadius` is copied into `World.battle.homeRadius` by `createLevelWorld` (12, `DEFAULT_HOME_RADIUS`, when the level has no restraint block). The AI also uses `homeRadius` to tell that a sent probe unit never left home.
- After contact the AI plays as before, with wave ticks shifted by `max(0, contactTick - earliest wave tick)`: contact before the earliest wave tick changes nothing, contact later sends the first wave at once and keeps the authored spacing between waves. Surplus spending resumes launching its spare force under the same rule.
- While the gate is shut the AI still stocks the next wave and the spare force (they wait at home as defenders, bounded by `maxSpareUnits`), and spends the rest on defence: once the build order is done, the bank is above `surplus.bankThreshold` and the spare force is full, it queues `defence.structure` (if affordable, its requirements are owned and it has a free site) until it owns or has queued `defence.max` of them. Anything beyond that stays in the bank; with level-01 income the bank stays under 20,000 until the fallback (`tests/integration/support/passiveSpends.ts`).
- Level-01: `homeRadius` 14, `fallbackTick` 12000 (ten minutes), defence `emplacement` x 3.

Enemy response (issue #574; orchestrator decision, owner to confirm): `enemy.response` is optional, `{retreatLossPercent, defenceRadius}`. Without it the AI does not track its waves and does not retreat, retarget or answer attacks. `retreatLossPercent` is a whole percent, 1 to 100; `defenceRadius` is whole tiles, 1 to `MAX_RESPONSE_RADIUS` (1024), Chebyshev. Rules, in `src/ai/waveResponse.ts`, `waveMemory.ts` and `defence.ts`, all commands only and no randomness:

- Wave memory: a launched wave is recorded as `AiMemory.wave` (its units by id and def id, its launched size, `spent`, `patrolStep`). Each think drops the units missing from the snapshot, so a later unit that reuses a dead unit's id is never a survivor.
- Retreat: when more than `retreatLossPercent` of the launched size is gone, the survivors attack-move to the yard (else the first structure; nothing when there is none) and the wave is spent until the next wave launches.
- Retarget: idle survivors of a live wave that are not within 3 tiles of a seen player structure attack-move to the one nearest the first of them. With no player structure seen they walk the seen glint fields in turn, skipping fields within `defenceRadius` of the AI's own structures (the snapshot cannot tell which field the player mines; orchestrator decision, owner to confirm).
- Defence: a structure whose hit points fell since the last think (`AiSnapshot.structureHealth` against `AiMemory.structureHealth`; a structure with no earlier reading is not attacked) makes idle infantry and vehicles within `defenceRadius` of it, that are not firing (`OwnedUnit.firing`, the weapon is cooling down), not in a live wave and not ordered this think, attack-move to it.
- Level-01: `retreatLossPercent` 60, `defenceRadius` 10.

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
