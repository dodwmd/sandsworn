import type { Sim, System } from "./tick";
import { toInt } from "./fixed";
import type { Vibration, VibrationPeak } from "./vibration";
import type { World } from "./world";
import { moveWyrm } from "./wyrmMove";
import { wyrmParamsOf, type WyrmParams, type WyrmTable } from "./wyrmParams";
import { devourNearest } from "./wyrmPrey";
import { humanOwners, warnOfHunt } from "./wyrmWarning";

function peakNear(
  world: World,
  id: number,
  params: WyrmParams,
  vibration: Vibration,
): VibrationPeak {
  const { x, y } = world.store;
  return vibration.strongestWithin(toInt(x[id]), toInt(y[id]), params.huntRange);
}

function devourWhenReady(world: World, table: WyrmTable, id: number, params: WyrmParams): void {
  const { cooldown } = world.store;
  if (cooldown[id] > 0) cooldown[id]--;
  if (cooldown[id] === 0 && devourNearest(world, table, id, params.devourRange)) {
    cooldown[id] = params.devourCooldown;
  }
}

function createWyrmSystem(table: WyrmTable, warningRange: number): System {
  return (world) => {
    const owners = humanOwners(world);
    for (const id of world.store.alive()) {
      const params = wyrmParamsOf(table, world.store.def[id]);
      if (params === null) continue;
      devourWhenReady(world, table, id, params);
      moveWyrm(world, id, params, peakNear(world, id, params, world.vibration));
      warnOfHunt(world, id, warningRange, owners);
    }
  };
}

export function installWyrms(sim: Sim, table: WyrmTable, warningRange: number): void {
  sim.systems.push(createWyrmSystem(table, warningRange));
}
