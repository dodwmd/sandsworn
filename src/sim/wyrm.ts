import type { Sim, System } from "./tick";
import type { Vibration } from "./vibration";
import { moveWyrm } from "./wyrmMove";
import { wyrmParamsOf, type WyrmTable } from "./wyrmParams";
import { devourNearest } from "./wyrmPrey";

function createWyrmSystem(table: WyrmTable, vibration: Vibration): System {
  return (world) => {
    const peak = vibration.strongest();
    for (const id of world.store.alive()) {
      const params = wyrmParamsOf(table, world.store.def[id]);
      if (params === null) continue;
      devourNearest(world, table, id, params.devourRange);
      moveWyrm(world, id, params, peak);
    }
  };
}

export function installWyrms(sim: Sim, table: WyrmTable, vibration: Vibration): void {
  sim.systems.push(createWyrmSystem(table, vibration));
}
