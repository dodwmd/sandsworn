import type { StructureDef, UnitDef } from "../../../src/data/schema";

export const structure = (id: string, patch: Partial<StructureDef> = {}): StructureDef => ({
  id,
  name: id,
  footprint: { w: 2, h: 2 },
  cost: 100,
  buildTime: 10,
  hp: 500,
  armour: "light",
  sight: 4000,
  power: 0,
  requires: [],
  function: "special",
  produces: [],
  ...patch,
});

export const sizedStructure = (id: string, w: number, h: number, sight: number): StructureDef =>
  structure(id, { footprint: { w, h }, sight });

export const unit = (id: string, patch: Partial<UnitDef> = {}): UnitDef => ({
  id,
  name: id,
  class: "infantry",
  cost: 100,
  buildTime: 10,
  hp: 200,
  armour: "light",
  speed: 10,
  sight: 1000,
  producedBy: [],
  ...patch,
});
