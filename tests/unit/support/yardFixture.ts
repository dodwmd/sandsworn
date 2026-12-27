import factions from "../../../src/data/factions.json";
import levels from "../../../src/data/levels/level-01.json";
import { loadGameData } from "../../../src/data/loader";
import story from "../../../src/data/story/level-01.json";
import structures from "../../../src/data/structures.json";
import units from "../../../src/data/units.json";
import { EntityKind, createDefLookup } from "../../../src/sim/defs";
import { fromInt, toInt } from "../../../src/sim/fixed";
import { footprintTable } from "../../../src/sim/footprints";
import { flierLookup } from "../../../src/sim/fliers";
import { installMovement } from "../../../src/sim/movement";
import { Sim } from "../../../src/sim/tick";
import { defSpeedTable } from "../../../src/sim/unitSpeeds";
import { createWorld, spawnEntity, type Player } from "../../../src/sim/world";

const players: Player[] = [
  { id: 0, factionId: "a", supplies: 0, powerProduced: 0, powerUsed: 0, isAI: false },
  { id: 1, factionId: "b", supplies: 0, powerProduced: 0, powerUsed: 0, isAI: true },
];

export const shipped = loadGameData({ factions, structures, units, levels: [levels], story });
export const lookup = createDefLookup(shipped);

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export function makeShippedSim(size: number): Sim {
  const sim = new Sim(createWorld({ width: size, height: size, seed: 5, players }));
  installMovement(
    sim,
    defSpeedTable(shipped, lookup),
    footprintTable(shipped, lookup),
    flierLookup(lookup),
  );
  return sim;
}

export function placeStructure(sim: Sim, defId: string, x: number, y: number): number {
  const entry = lookup.structure(defId);
  if (!entry) throw new Error(`no structure ${defId}`);
  return spawnEntity(sim.world, {
    def: entry.index,
    kind: EntityKind.structure,
    owner: 0,
    x: fromInt(x),
    y: fromInt(y),
    hp: 100,
  });
}

export function infantry(sim: Sim, x: number, y: number): number {
  const entry = lookup.unit("infantry");
  if (!entry) throw new Error("no infantry");
  return spawnEntity(sim.world, {
    def: entry.index,
    kind: EntityKind.unit,
    owner: 0,
    x: fromInt(x),
    y: fromInt(y),
    hp: 10,
  });
}

export function footprintRect(defId: string, x: number, y: number): Rect {
  const def = lookup.structure(defId)?.def;
  if (!def) throw new Error(`no structure ${defId}`);
  return { x, y, ...def.footprint };
}

export function inside(rect: Rect, x: number, y: number): boolean {
  return x >= rect.x && x < rect.x + rect.w && y >= rect.y && y < rect.y + rect.h;
}

export function touchesRect(sim: Sim, id: number, rect: Rect): boolean {
  const { x, y } = sim.world.store;
  const lowX = toInt(x[id]);
  const lowY = toInt(y[id]);
  const highX = toInt(x[id] + 0xffff);
  const highY = toInt(y[id] + 0xffff);
  return [lowX, highX].some((tx) => [lowY, highY].some((ty) => inside(rect, tx, ty)));
}
