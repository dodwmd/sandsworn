# Sim Boundary Contract

```text
createWorld(init: WorldInit)       -> World         (WorldInit: width, height, seed, players[], tiles?)
sim.submit(command, player)       -> void          (queued; copied on submit)
step(world)                        -> Event[]       (advance exactly one tick)
snapshot(world)                    -> ReadonlyWorld (render/UI read-only view)
hash(world)                        -> string        (determinism checks)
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
