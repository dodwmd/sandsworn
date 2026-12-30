import type { LevelDef } from "../../../src/data/schema";
import type { DefLookup } from "../../../src/sim/defs";
import { toInt } from "../../../src/sim/fixed";
import type { Sim } from "../../../src/sim/tick";

function ownHarvesters(sim: Sim, defs: DefLookup, owner: number): number[] {
  const { store } = sim.world;
  const harvester = defs.unit("harvester")?.index;
  return [...store.alive()].filter(
    (id) => store.def[id] === harvester && store.owner[id] === owner,
  );
}

function nearestField(level: LevelDef, from: { x: number; y: number }): { x: number; y: number } {
  const distance = (field: { x: number; y: number }): number =>
    Math.abs(field.x - from.x) + Math.abs(field.y - from.y);
  const [first, ...others] = level.glintFields;
  return others.reduce((best, field) => (distance(field) < distance(best) ? field : best), first);
}

export function sendHarvestersToWork(
  sim: Sim,
  level: LevelDef,
  defs: DefLookup,
  owner: number,
): number[] {
  const unitIds = ownHarvesters(sim, defs, owner);
  const { store } = sim.world;
  const first = unitIds[0];
  const field = nearestField(level, { x: toInt(store.x[first]), y: toInt(store.y[first]) });
  sim.submit({ type: "harvest", unitIds, x: field.x, y: field.y }, owner);
  return unitIds;
}

export function stepUntilPaid(sim: Sim, owner: number, limit: number): void {
  const before = sim.world.players[owner].supplies;
  for (let tick = 0; tick < limit && sim.world.players[owner].supplies <= before; tick++) {
    sim.step();
  }
}
