import { createDefLookup, EntityKind, type DefLookup } from "../../../src/sim/defs";
import { fromInt } from "../../../src/sim/fixed";
import { installFog } from "../../../src/sim/fogSystem";
import { sightTable } from "../../../src/sim/sight";
import { Sim } from "../../../src/sim/tick";
import { createWorld, spawnEntity, type Player } from "../../../src/sim/world";
import { sizedStructure, unit } from "./defBuilders";
import { defIndexOf } from "./defIndex";

const players: Player[] = [
  { id: 0, factionId: "a", supplies: 0, powerProduced: 0, powerUsed: 0, isAI: false },
  { id: 1, factionId: "b", supplies: 0, powerProduced: 0, powerUsed: 0, isAI: true },
];

export const tables = {
  factions: new Map(),
  structures: new Map([
    ["hut", sizedStructure("hut", 1, 1, 2000)],
    ["fort", sizedStructure("fort", 3, 3, 2000)],
    ["hall", sizedStructure("hall", 5, 1, 2000)],
  ]),
  units: new Map([["scout", unit("scout", { sight: 3999 })]]),
};

const shapeTables = {
  factions: new Map(),
  structures: new Map([
    ["fort", sizedStructure("fort", 3, 3, 2000)],
    ["barn", sizedStructure("barn", 3, 2, 2000)],
    ["tall", sizedStructure("tall", 2, 3, 2000)],
    ["hall", sizedStructure("hall", 5, 1, 2000)],
    ["post", sizedStructure("post", 1, 5, 2000)],
    ["slab", sizedStructure("slab", 2, 2, 2000)],
    ["pebble", sizedStructure("pebble", 1, 1, 500)],
  ]),
  units: new Map([["scout", unit("scout", { sight: 3999 })]]),
};

export const SHAPES = {
  fort: { def: defIndexOf(shapeTables, "fort"), w: 3, h: 3 },
  barn: { def: defIndexOf(shapeTables, "barn"), w: 3, h: 2 },
  tall: { def: defIndexOf(shapeTables, "tall"), w: 2, h: 3 },
  hall: { def: defIndexOf(shapeTables, "hall"), w: 5, h: 1 },
  post: { def: defIndexOf(shapeTables, "post"), w: 1, h: 5 },
  slab: { def: defIndexOf(shapeTables, "slab"), w: 2, h: 2 },
};
export const PEBBLE = defIndexOf(shapeTables, "pebble");
export const SHAPE_SCOUT = defIndexOf(shapeTables, "scout");
export const SHAPE_RADIUS = 2;

export const defs: DefLookup = createDefLookup(tables);
export const HUT = defIndexOf(tables, "hut");
export const FORT = defIndexOf(tables, "fort");
export const HALL = defIndexOf(tables, "hall");
export const SCOUT = defIndexOf(tables, "scout");

type AddEntity = (owner: number, def: number, x: number, y: number) => number;

export interface FogSetup {
  readonly sim: Sim;
  readonly add: AddEntity;
}

export function setup(width = 32, height = 32, scoutDef = SCOUT): FogSetup {
  const sim = new Sim(createWorld({ width, height, seed: 1, players }));
  const add: AddEntity = (owner, def, x, y) =>
    spawnEntity(sim.world, {
      def,
      kind: def === scoutDef ? EntityKind.unit : EntityKind.structure,
      owner,
      x: fromInt(x),
      y: fromInt(y),
      hp: 10,
    });
  return { sim, add };
}

export function withShapes(): FogSetup & { fog: NonNullable<Sim["fog"]> } {
  const base = setup(32, 32, SHAPE_SCOUT);
  const fog = installFog(base.sim, createDefLookup(shapeTables), sightTable(shapeTables));
  return { ...base, fog };
}

export function withFog(width = 32, height = 32): FogSetup & { fog: NonNullable<Sim["fog"]> } {
  const base = setup(width, height);
  const fog = installFog(base.sim, defs, sightTable(tables));
  return { ...base, fog };
}
