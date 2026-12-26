# Data Model

All definitions live in JSON (Zod-validated); runtime state lives in the sim `World`.

## Definitions (static)

- **FactionDef**: `id`, `name`, `description`, `playStyle`, `color`, `structures: id[]`, `units: id[]`, `modifiers` (e.g. build speed, harvest rate), `specialAbility?`.
- **StructureDef**: `id`, `name`, `footprint {w,h}`, `cost`, `buildTime`, `hp`, `power` (+produce / -consume), `requires: id[]`, `function` (`yard|power|refinery|barracks|factory|airpad|turret|special`), `produces: unitId[]`, `weapon?`, `factionOnly?`.
- **UnitDef**: `id`, `name`, `class` (`infantry|vehicle|harvester|air|worm`), `cost`, `buildTime`, `hp`, `speed`, `sight`, `weapon?`, `harvest? {capacity, rate}`, `lift? {capacity}`, `producedBy`.
- **WeaponDef**: `damage`, `range`, `cooldown`, `targets: (ground|air|structure)[]` (non-empty, no duplicates; a weapon may list several).
- **LevelDef**: `id`, `name`, `map {width,height,tiles|generator+seed}`, `playerStart {x,y}`, `startingSupplies`, `enemy {faction, start, buildOrder, waves, waveGraceTicks?}`, `glintFields`, `wyrms {count, spawn, params}`, `winCondition`, `loseCondition`, `storyRefs`.
- **StoryBeat**: `id`, `levelId`, `factionId`, `kind` (`briefing|debrief-win|debrief-lose`), `title`, `paragraphs[]`, `speaker?`.

## Runtime state (sim; stored as flat typed arrays, fixed-point ints)

- **World**: `tick`, `rngState`, `grid` (tiles), `store` (EntityStore: entities and id allocation), `players[]`, `events[]`.
- **Tile**: `terrain` (`sand|rock|glint`), `glint` amount, `slab: boolean`, `occupant?`.
- **Player**: `id`, `factionId`, `supplies`, `powerProduced`, `powerUsed`, `isAI` (`productionQueues` is added by the production issue).
- **Structure/Unit entity**: `id`, `defId`, `owner`, `x,y`, `hp`, `order`, `path`, `cooldown`, `cargo?`, `carriedBy?`.
- **Wyrm entity**: `id`, `x,y`, `state` (`roam|hunt|surface|submerge`), `targetId?`, `timer`.
- **Vibration map**: per-tile intensity with decay.
- **Storm**: `id`, `warnTicks`, `startTick`, `dir`, `speed`, `width`, `damage`.
- **Visibility**: per-player `Uint8Array` (0 hidden, 1 explored, 2 visible).
- **Event**: tagged union on `type`: `wyrmWarning{x,y}|unitDevoured{id}|structureDestroyed{id}|buildComplete{id}|victory{player}|defeat{player}|commandRejected{reason,player}`, consumed by render/UI.
- **Command ids**: fields naming a StructureDef or UnitDef (`structureId`, `unitId` in production commands) carry the string `id` of the definition; fields naming runtime entities carry numeric entity ids (see contracts/commands.md).

## Persistence

- **CampaignProgress**: `{version, completedLevels: {levelId: factionId[]}, lastFaction}` in `localStorage`.

## Key rules / state transitions

- Structure placement: all footprint tiles `slab` and free. Slab placement: tile `terrain=rock`, not slab.
- Production item: `queued -> building -> ready (-> placed | spawned)`; pauses if supplies < remaining cost step.
- Wyrm: `roam -> hunt -> surface -> submerge -> roam`.
- Unit: `idle <-> moving <-> attacking`; harvester: `idle -> toGlint -> mining -> toRefinery -> unloading`.
- Battle: `running -> victory | defeat` (terminal).
