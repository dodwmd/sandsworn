import type { StructureDef, UnitDef } from "../../../src/data/schema";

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

export const unit = (id: string, overrides: Partial<UnitDef> = {}): UnitDef => ({
  id,
  name: id,
  class: "infantry",
  cost: 100,
  buildTime: 10,
  hp: 200,
  armour: "light",
  speed: 10,
  sight: 2000,
  producedBy: [],
  ...overrides,
});
