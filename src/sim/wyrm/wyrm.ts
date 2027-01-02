import type { Sim, System } from "../tick";
import { toInt } from "../fixed";
import type { Vibration, VibrationPeak } from "./vibration";
import type { World } from "../world";
import { noteWyrmMove, positionOf } from "./wyrmDisturbance";
import { moveWyrm } from "./wyrmMove";
import { wyrmParamsOf, type WyrmParams, type WyrmTable } from "./wyrmParams";
import { devourNearest } from "./wyrmPrey";
import { resurfaceDueWyrms, submergeWyrm } from "./wyrmSubmerge";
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

function devourAndSubmerge(
  world: World,
  table: WyrmTable,
  id: number,
  params: WyrmParams,
): boolean {
  const { cooldown } = world.store;
  if (cooldown[id] > 0) cooldown[id]--;
  if (cooldown[id] !== 0 || !devourNearest(world, table, id, params.devourRange)) return false;
  submergeWyrm(world, id, params);
  return true;
}

function createWyrmSystem(table: WyrmTable, warningRange: number): System {
  return (world) => {
    const owners = humanOwners(world);
    for (const id of world.store.alive()) {
      const params = wyrmParamsOf(table, world.store.def[id]);
      if (params === null) continue;
      if (devourAndSubmerge(world, table, id, params)) continue;
      const before = positionOf(world, id);
      moveWyrm(world, id, params, peakNear(world, id, params, world.vibration));
      noteWyrmMove(world, id, before);
      warnOfHunt(world, id, warningRange, owners);
    }
    resurfaceDueWyrms(world, table);
  };
}

export function installWyrms(sim: Sim, table: WyrmTable, warningRange: number): void {
  sim.systems.push(createWyrmSystem(table, warningRange));
}
