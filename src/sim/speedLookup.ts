import { scaled } from "./production-math";
import { NEUTRAL_SPEED_PER_MILLE, type World } from "./world";

export function speedOfDef(speeds: Int32Array, def: number): number {
  if (def < 0 || def >= speeds.length) {
    throw new Error(`def ${String(def)} has no entry in the speed table`);
  }
  return speeds[def];
}

export function speedOfUnit(world: World, speeds: Int32Array, id: number): number {
  const base = speedOfDef(speeds, world.store.def[id]);
  const perMille = world.unitSpeedPerMille[world.store.owner[id]] ?? NEUTRAL_SPEED_PER_MILLE;
  return scaled(base, perMille);
}
