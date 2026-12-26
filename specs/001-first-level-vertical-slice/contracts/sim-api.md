# Sim Boundary Contract

```text
createWorld(init: WorldInit)  -> World         (WorldInit: width, height, seed, players[], tiles?)
new Sim(world)                -> Sim
sim.submit(command, player)   -> void          (queued; sanitized copy; invalid input is rejected, never thrown; definition ids are strings, entity ids numbers; arrays over the entity capacity are rejected)
sim.step()                    -> SimEvent[]    (advance exactly one tick)
sim.snapshot()                -> Snapshot      (render/UI read-only view)
sim.log                       -> LoggedCommand[] (copy of applied {tick, player, command} entries)
hash(world)                   -> string        (determinism checks; lands with T021/T022)
```

- A LevelDef-to-WorldInit adapter lands with the level loader (T012).
- Render and UI never mutate `World`; they call `submit`.
- The game loop accumulates real time and calls `step` at a fixed 20 Hz; render interpolates.
- `src/sim` and `src/ai` MUST NOT import from `src/render`, `src/ui`, `@babylonjs/*`, or DOM types.

## Worker protocol

```text
main -> worker: {type:'init', level, factions, seed} | {type:'commands', cmds[]}
worker -> main: {type:'snapshot', tick, entities(typed arrays), events[], vis}
```

Snapshots are transferred each tick; the renderer interpolates the last two. Headless tests use `Sim` directly.

### Worker host

- `src/worker/sim.worker.ts` wires the worker global scope to `attachSimHost` (`src/worker/attach.ts`); the logic lives in `SimHost` (message handling, one snapshot per tick) and `FixedStepLoop` (accumulator).
- The loop wakes every 25 ms on an injected monotonic clock, runs one tick per 50 ms of elapsed time and at most 5 ticks per wake; backlog beyond that is dropped, keeping only the sub-step remainder.
- Commands are submitted for player 0, the local player. Commands before `init`, malformed messages and failed inits answer `{type:'error', message}`; the host keeps running.
- Snapshots hold living entities only. Positions are fixed-point divided by `ONE`. Every column buffer is freshly allocated and transferred. `vis` is empty until the fog snapshot grid lands.
- The main thread starts the worker with `createWorkerTransport()` from `src/game/workerTransport.ts` and passes it to `new SimClient(...)`.
