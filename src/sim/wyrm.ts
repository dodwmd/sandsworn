import type { Sim, System } from "./tick";
import { toInt } from "./fixed";
import type { Vibration, VibrationPeak } from "./vibration";
import type { World } from "./world";
import { moveWyrm } from "./wyrmMove";
import { wyrmParamsOf, type WyrmParams, type WyrmTable } from "./wyrmParams";
import { devourNearest } from "./wyrmPrey";

function peakNear(
  world: World,
  id: number,
  params: WyrmParams,
  vibration: Vibration,
): VibrationPeak {
  const { x, y } = world.store;
  return vibration.strongestWithin(toInt(x[id]), toInt(y[id]), params.huntRange);
}

function createWyrmSystem(table: WyrmTable, vibration: Vibration): System {
  return (world) => {
    for (const id of world.store.alive()) {
      const params = wyrmParamsOf(table, world.store.def[id]);
      if (params === null) continue;
      devourNearest(world, table, id, params.devourRange);
      moveWyrm(world, id, params, peakNear(world, id, params, vibration));
    }
  };
}

export function installWyrms(sim: Sim, table: WyrmTable, vibration: Vibration): void {
  sim.systems.push(createWyrmSystem(table, vibration));
}
