import { EntityKind } from "./defs";
import { toInt } from "./fixed";
import { Stepping } from "./orderState";
import type { Sim, System } from "./tick";
import type { World } from "./world";
import { isPreyDef, type WyrmTable } from "./wyrmParams";

function isMovingGroundUnit(world: World, table: WyrmTable, id: number): boolean {
  const { store } = world;
  return (
    store.kind[id] === EntityKind.unit &&
    store.stepping[id] !== Stepping.Idle &&
    isPreyDef(table, store.def[id])
  );
}

function createEmitter(table: WyrmTable, moveStrength: number): System {
  return (world) => {
    const { store, grid, vibration } = world;
    vibration.decay();
    for (const id of store.alive()) {
      if (!isMovingGroundUnit(world, table, id)) continue;
      const x = toInt(store.x[id]);
      const y = toInt(store.y[id]);
      vibration.emit(x, y, moveStrength, grid.isSafe(x, y));
    }
  };
}

export function installVibration(sim: Sim, table: WyrmTable, moveStrength: number): void {
  sim.systems.push(createEmitter(table, moveStrength));
}
