import type { StructureDef, UnitDef } from "../../../src/data/schema";
import { createDefLookup, EntityKind, type DefLookup } from "../../../src/sim/defs";
import { fromInt } from "../../../src/sim/fixed";
import { installFog } from "../../../src/sim/fogSystem";
import { sightTable } from "../../../src/sim/sight";
import { Sim } from "../../../src/sim/tick";
import { createWorld, spawnEntity, type Player } from "../../../src/sim/world";

const players: Player[] = [
  { id: 0, factionId: "a", supplies: 0, powerProduced: 0, powerUsed: 0, isAI: false },
  { id: 1, factionId: "b", supplies: 0, powerProduced: 0, powerUsed: 0, isAI: true },
];

export const structure = (id: string, w: number, h: number, sight: number): StructureDef => ({
  id,
  name: id,
  footprint: { w, h },
  cost: 100,
  buildTime: 10,
  hp: 500,
  armour: "light",
  sight,
  power: 0,
  requires: [],
  function: "special",
  produces: [],
});

const unit = (id: string, sight: number): UnitDef => ({
  id,
  name: id,
  class: "infantry",
  cost: 100,
  buildTime: 10,
  hp: 200,
  armour: "light",
  speed: 10,
  sight,
  producedBy: [],
});

export const tables = {
  factions: new Map(),
  structures: new Map([
    ["hut", structure("hut", 1, 1, 2000)],
    ["fort", structure("fort", 3, 3, 2000)],
    ["hall", structure("hall", 5, 1, 2000)],
  ]),
  units: new Map([["scout", unit("scout", 3999)]]),
};

const shapeTables = {
  factions: new Map(),
  structures: new Map([
    ["fort", structure("fort", 3, 3, 2000)],
    ["barn", structure("barn", 3, 2, 2000)],
    ["tall", structure("tall", 2, 3, 2000)],
    ["hall", structure("hall", 5, 1, 2000)],
    ["post", structure("post", 1, 5, 2000)],
    ["slab", structure("slab", 2, 2, 2000)],
    ["pebble", structure("pebble", 1, 1, 500)],
  ]),
  units: new Map([["scout", unit("scout", 3999)]]),
};

export const SHAPES = {
  fort: { def: 0, w: 3, h: 3 },
  barn: { def: 1, w: 3, h: 2 },
  tall: { def: 2, w: 2, h: 3 },
  hall: { def: 3, w: 5, h: 1 },
  post: { def: 4, w: 1, h: 5 },
  slab: { def: 5, w: 2, h: 2 },
} as const;
export const PEBBLE = 6;
export const SHAPE_SCOUT = 7;
export const SHAPE_RADIUS = 2;

export const defs: DefLookup = createDefLookup(tables);
export const HUT = 0;
export const FORT = 1;
export const HALL = 2;
export const SCOUT = 3;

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
