# Sim Boundary Contract

```text
createLevelWorld(data, level, {seed, factions}) -> World   (src/sim/levelWorld.ts: createWorld plus starting slabs, one yard per seat at playerStart / enemy.start, level startingSupplies; seat 0 is the player, seat 1 the AI enemy and must be the house resolveEnemyFaction gives (at most two seats); rejects generated maps (already rejected at load), unknown houses and a yard that does not fit on a slab; structure spawning shares `trySpawnStructure` (src/sim/structureSpawn.ts) with `placeStructure`; spawns no wyrms, #184)
createWorld(init: WorldInit)  -> World         (WorldInit: width, height, seed, players[], tiles?)
new Sim(world)                -> Sim
sim.submit(command, player)   -> void          (queued; sanitized copy; invalid input is rejected, never thrown; definition ids are strings, entity ids numbers; arrays over the entity capacity are rejected; at most 1024 commands wait for the next step, the newest beyond that are dropped and answered by one `commandRejected{tooManyCommands}` per overflowing player, so a paused loop cannot grow the queue)
sim.step()                    -> SimEvent[]    (advance exactly one tick)
sim.snapshot()                -> Snapshot      (render/UI read-only view)
sim.log                       -> LoggedCommand[] (copy of applied {tick, player, command} entries)
hashWorld(world)              -> string        (8 hex digits, FNV-1a over tick, rngState, players, grid, vibration, production and entity columns for all slots below the high-water mark, dead ones included; determinism checks)
```

- `sim.systems` run in order after commands; `sim.handlers` run in order for every validated command and the first rejection wins (nothing a handler does before accepting may change state, because a rejected command is not logged). Systems and features register handlers rather than editing the tick.
- Canonical game system order, installed by `installGameSystems` (`src/sim/gameSystems.ts`): one fixed list (below); fog is the Sim-owned layer (`attachFog`) and updates after all systems. Movement runs first so a unit completed by production spawns onto the tiles left after this tick's movement (a unit parked on the exit cell that is ordered away is gone before the spawn). The order is observable in world hashes; changing it changes replay hashes. Later systems (economy, storm) take these canonical positions, and each later PR pins its position with a test like the parked-unit one in `tests/unit/gameSystems.test.ts`:
  - movement, vibration, wyrms, economy, production, storm (last, so it sees this tick's final positions); the vibration emitter decays the map and then emits from the positions movement just produced; wyrms run right after it and before economy (a harvester eaten by a wyrm does not unload that tick) and read `world.vibration`, a hashed World field; `installGameSystems(sim, data, level)` takes the level for the wyrm `warningRange`; vibration from harvesting and weapons joins the emitter with the economy and combat systems; income is spendable the same tick; the storm system (installed by #163, from `level.storms` via `stormScheduleOf` in `src/sim/stormSchedule.ts`) installs after production and before the fog layer, so it sees this tick's final positions and the storm sees units spawned or moved this tick; `StormDef.dir` is the heading the front travels in whole degrees (0 east, 90 south, converted with a fixed sine table in `src/sim/trig.ts`), the front starts at the map corner it reaches first, and the order is pinned by `tests/unit/gameSystemsOrder.test.ts`;
  - the enemy AI system (`installEnemyAi`, `src/sim/enemyAi.ts`, #143) installs after storm and before the fog layer, so it reads the world as this tick's systems left it. Commands are drained at the start of `step`, so what the AI submits is validated and applied at the start of the next tick like a human's. It thinks once per `AI_THINK_INTERVAL_TICKS` (one second, `TICKS_PER_SECOND`) on ticks that are a multiple of it, for every `isAI` player, and installs nothing when there is none. Its `EnemyConfig` comes from `enemyConfigFromLevel` with the player's own house (the `opposite` literal is already resolved by `createLevelWorld`) and only that house's structure and unit lists; its `AiMemory` lives in the system's closure; it draws no randomness. The snapshot it plans from: own structures and units (activity `idle` when the order is idle, else `busy`), queue items with `remaining = cost - spent`, finished structures with a placement site (the free slab spot nearest the AI's first structure, row order on a tie, none claimed twice in one think), level glint field centres the player has seen (visible or explored), and enemy structures on visible tiles; without a fog layer everything counts as seen. The AI cannot lay slabs, so a ready structure with no slab spot stays ready. Pinned by `tests/unit/gameSystemsOrder.test.ts` and the same-tick-completion test in `tests/unit/enemyAi.test.ts`.
  - fog stays a Sim-owned layer after all systems.
- Entity positions are 16.16 fixed point (`fromInt`, `toInt`). Entity `def` indexes come from the single `createDefLookup` registry: structures in data order, then units in data order (see data-model.md).
- A LevelDef-to-WorldInit adapter lands with the level loader (T012).
- Render and UI never mutate `World`; they call `submit`.
- The game loop accumulates real time and calls `step` at a fixed 20 Hz; render interpolates.
- `src/sim` and `src/ai` MUST NOT import from `src/render`, `src/ui`, `@babylonjs/*`, or DOM types.

## Worker protocol

```text
main -> worker: {type:'init', level, factions, seed} | {type:'commands', cmds[]} | {type:'control', action:'pause'|'resume'|'speed', value?}
worker -> main: {type:'snapshot', tick, entities(typed arrays), events[], vis}
```

Snapshots are transferred each tick; the renderer interpolates the last two. Headless tests use `Sim` directly.

### Worker host

- `src/worker/sim.worker.ts` wires the worker global scope to `attachSimHost` (`src/worker/attach.ts`); the logic lives in `SimHost` (message handling, one snapshot per tick) and `FixedStepLoop` (accumulator).
- The loop wakes every 25 ms on an injected monotonic clock, runs one tick per 50 ms of elapsed time and at most 5 ticks per wake; backlog beyond that is dropped, keeping only the sub-step remainder.
- Commands from the page are submitted for player 0, the local player; seat 1's commands come from the enemy AI system inside the sim, never from a message. Commands before `init`, malformed messages and failed inits answer `{type:'error', message}`; the host keeps running.
- `control` drives the step loop: `pause` stops ticking, `resume` restarts it from the current clock (no catch-up burst; at most 5 ticks per wake still applies), `speed` takes a finite `value` in (0, 8] (`SimClient.setSpeed`). Only own `action` and `value` fields are read; a missing, non-numeric, non-finite, zero, negative or over-8 value, or an unknown action, answers `{type:'error'}` and leaves the loop unchanged. Control works before `init`. Commands submitted while paused are accepted and queued in the sim; they are applied, and their events reported, on the first tick after resume.
- Snapshots hold living entities only. Positions are fixed-point divided by `ONE`. Every column buffer is freshly allocated and transferred. `vis` is the local player's (player 0) fog grid, one byte per tile in row-major order (0 hidden, 1 explored, 2 visible), and `entities` holds only that player's own entities plus entities on visible cells. A sim without fog installed sends every living entity and an empty `vis`.
- Entity ids in a snapshot are store slot indices without a generation. A slot freed and respawned between two ticks keeps its id, so `SnapshotBuffer` interpolates the new entity from the dead one for that one tick (pinned in `tests/unit/worker-loopback.test.ts`).
- `owner` is a `Uint8Array`: the sim's neutral owner (-1) travels as 255 (`NEUTRAL_WIRE_OWNER`); consumers map it back with `ownerFromWire` before using renderer owner values.
- A system that throws inside a step posts `{type:'error'}`, drops the sim and stops stepping until a new `init`. Worker `onerror` and `onmessageerror` are mapped by `createWorkerTransport` into the same `{type:'error'}` message, so `SimClient.onError` is the single error path.
- `init` builds its level and faction registry lazily from the shared game data (`loadGameData`); an invalid data set or an unknown level or faction answers an error message.
- The main thread starts the worker with `createWorkerTransport()` from `src/game/workerTransport.ts` and passes it to `new SimClient(...)`.
