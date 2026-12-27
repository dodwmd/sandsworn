# Sim Boundary Contract

```text
createWorld(init: WorldInit)  -> World         (WorldInit: width, height, seed, players[], tiles?)
new Sim(world)                -> Sim
sim.submit(command, player)   -> void          (queued; sanitized copy; invalid input is rejected, never thrown; definition ids are strings, entity ids numbers; arrays over the entity capacity are rejected; at most 1024 commands wait for the next step, the newest beyond that are dropped and answered by one `commandRejected{tooManyCommands}` per overflowing player, so a paused loop cannot grow the queue)
sim.step()                    -> SimEvent[]    (advance exactly one tick)
sim.snapshot()                -> Snapshot      (render/UI read-only view)
sim.log                       -> LoggedCommand[] (copy of applied {tick, player, command} entries)
hashWorld(world)              -> string        (8 hex digits, FNV-1a over tick, rngState, players, grid, vibration, battle, production and entity columns for all slots below the high-water mark, dead ones included; determinism checks)
```

- `sim.systems` run in order after commands; `sim.handlers` run in order for every validated command and the first rejection wins (nothing a handler does before accepting may change state, because a rejected command is not logged). Systems and features register handlers rather than editing the tick.
- Canonical game system order, installed by `installGameSystems` (`src/sim/gameSystems.ts`): one fixed list (below); fog is the Sim-owned layer (`attachFog`) and updates after all systems. Movement runs first so a unit completed by production spawns onto the tiles left after this tick's movement (a unit parked on the exit cell that is ordered away is gone before the spawn). The order is observable in world hashes; changing it changes replay hashes. Later systems (economy, storm) take these canonical positions, and each later PR pins its position with a test like the parked-unit one in `tests/unit/gameSystems.test.ts`:
  - movement, vibration, wyrms, combat, victory, economy, production, storm (last, so it sees this tick's final positions). Combat (#24) sits after wyrms (a unit devoured this tick does not fire) and after movement (a unit moved into range fires on arrival), and victory directly after combat (the tick of the last kill reports the outcome); the economy (#164) installs between victory and production. `tests/unit/gameSystems-combat.test.ts` pins combat after movement and wyrms, and victory after combat. The vibration emitter decays the map and then emits from the positions movement just produced; wyrms run right after it and before economy (a harvester eaten by a wyrm does not unload that tick) and read `world.vibration`, a hashed World field; `installGameSystems(sim, data, level)` takes the level for the wyrm `warningRange`; vibration from harvesting and weapons joins the emitter with the economy and combat systems; income is spendable the same tick; the storm system (#163) must install after production, not after movement;
  - fog stays a Sim-owned layer after all systems.
- Entity positions are 16.16 fixed point (`fromInt`, `toInt`). Entity `def` indexes come from the single `createDefLookup` registry: structures in data order, then units in data order (see data-model.md).
- Combat (`src/sim/combat.ts`, issue #24): every armed, owned entity with a zero cooldown fires at one target per tick; shooters resolve simultaneously (damage is summed, then applied in ascending id order, so two units can kill each other) and a destroyed entity emits `unitDied` or `structureDestroyed` and is freed. Damage is `scaledDamage(weapon.damage, multiplier)` = `max(1, floor(damage x multiplier / 1000))` for a positive damage and multiplier, 0 when either is 0 (`src/sim/damage.ts`). The attacker reference point is the centre of its footprint; range is the Euclidean distance to the nearest point of the target footprint, compared in fixed point (`range` thousandths x `ONE` / 1000, floored). A weapon hits a target class listed in `targets` (`structure`; `air` for class `air`; otherwise `ground`); a sandwyrm is never targetable (armour class stays `heavy`, never read), and owner -1 entities and same-owner entities are never hostile. Auto-acquire (units on idle, hold or attack-move orders, and structures) picks the nearest hostile target through the `SpatialHash`, ties broken by the lowest id; an `attack` order keeps its ordered target, waits while it is out of range (pursuit is #196) and returns to idle when the target is dead or untargetable. `move` orders never fire. The cooldown column holds the ticks until the next shot.
- Victory (`src/sim/victory.ts`): `world.battle` is `{outcome, seen}` and both are hashed. `seen[player]` is set when a structure is first spawned for that player. A side (human or AI players) is beaten when one of its players has owned a structure and none now owns one. When the human side is beaten, `defeat{player}` is emitted for each human that owned a structure; otherwise when the AI side is beaten, `victory{player}` for each human. Defeat wins a same-tick tie. Once `outcome` is not `Running` it never changes, combat stops and no further battle events are emitted.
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
- Commands are submitted for player 0, the local player. Commands before `init`, malformed messages and failed inits answer `{type:'error', message}`; the host keeps running.
- `control` drives the step loop: `pause` stops ticking, `resume` restarts it from the current clock (no catch-up burst; at most 5 ticks per wake still applies), `speed` takes a finite `value` in (0, 8] (`SimClient.setSpeed`). Only own `action` and `value` fields are read; a missing, non-numeric, non-finite, zero, negative or over-8 value, or an unknown action, answers `{type:'error'}` and leaves the loop unchanged. Control works before `init`. Commands submitted while paused are accepted and queued in the sim; they are applied, and their events reported, on the first tick after resume.
- Snapshots hold living entities only. Positions are fixed-point divided by `ONE`. Every column buffer is freshly allocated and transferred. `vis` is the local player's (player 0) fog grid, one byte per tile in row-major order (0 hidden, 1 explored, 2 visible), and `entities` holds only that player's own entities plus entities on visible cells. A sim without fog installed sends every living entity and an empty `vis`.
- Entity ids in a snapshot are store slot indices without a generation. A slot freed and respawned between two ticks keeps its id, so `SnapshotBuffer` interpolates the new entity from the dead one for that one tick (pinned in `tests/unit/worker-loopback.test.ts`).
- `owner` is a `Uint8Array`: the sim's neutral owner (-1) travels as 255 (`NEUTRAL_WIRE_OWNER`); consumers map it back with `ownerFromWire` before using renderer owner values.
- A system that throws inside a step posts `{type:'error'}`, drops the sim and stops stepping until a new `init`. Worker `onerror` and `onmessageerror` are mapped by `createWorkerTransport` into the same `{type:'error'}` message, so `SimClient.onError` is the single error path.
- `init` builds its level and faction registry lazily from the shared game data (`loadGameData`); an invalid data set or an unknown level or faction answers an error message.
- The main thread starts the worker with `createWorkerTransport()` from `src/game/workerTransport.ts` and passes it to `new SimClient(...)`.
