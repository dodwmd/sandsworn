import { describe, expect, it } from "vitest";
import factions from "../../src/data/factions.json";
import levels from "../../src/data/levels/level-01.json";
import { loadGameData } from "../../src/data/loader";
import type { UnitDef } from "../../src/data/schema";
import story from "../../src/data/story/level-01.json";
import structures from "../../src/data/structures.json";
import units from "../../src/data/units.json";
import { createDefLookup, type DefTables } from "../../src/sim/defs";
import { ONE } from "../../src/sim/fixed";
import { defSpeedTable } from "../../src/sim/unitSpeeds";

const shipped = loadGameData({ factions, structures, units, levels: [levels], story });

function unitWithSpeed(id: string, speed: number): UnitDef {
  return {
    id,
    name: id,
    class: "infantry",
    cost: 1,
    buildTime: 1,
    hp: 1,
    armour: "light",
    speed,
    sight: 1,
    producedBy: [],
  };
}

function tablesOf(...defs: UnitDef[]): DefTables {
  return {
    factions: new Map(),
    structures: new Map(),
    units: new Map(defs.map((def) => [def.id, def])),
  };
}

function speedsOf(tables: DefTables): Int32Array {
  return defSpeedTable(tables, createDefLookup(tables));
}

describe("defSpeedTable", () => {
  it("converts thousandths of a tile per tick to 16.16 fixed point, indexed by def", () => {
    const table = speedsOf(tablesOf(unitWithSpeed("slow", 60), unitWithSpeed("fast", 1000)));
    expect([...table]).toEqual([Math.floor((60 * ONE) / 1000), ONE]);
  });

  it("rounds a fractional fixed-point speed down", () => {
    expect([...speedsOf(tablesOf(unitWithSpeed("odd", 70)))]).toEqual([4587]);
  });

  it("covers every def and gives every shipped structure a speed of zero", () => {
    const table = speedsOf(shipped);
    expect(table).toHaveLength(structures.length + units.length);
    expect([...table.subarray(0, structures.length)].every((speed) => speed === 0)).toBe(true);
  });

  it("gives each shipped unit its data speed at the index the lookup assigns", () => {
    const lookup = createDefLookup(shipped);
    const table = defSpeedTable(shipped, lookup);
    for (const def of units) {
      expect(table[lookup.unit(def.id)?.index ?? -1]).toBe(Math.floor((def.speed * ONE) / 1000));
    }
  });
});
