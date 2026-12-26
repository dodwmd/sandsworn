import { describe, expect, it } from "vitest";
import { MAX_PRODUCTION_MODIFIER } from "../../src/data/limits";
import { createDefLookup, defsInIndexOrder } from "../../src/sim/defs";
import { DEFS } from "./support/productionFixture";

const STRUCTURE_COUNT = ["yard", "plant", "works", "blue-only", "tap"].length;

describe("createDefLookup", () => {
  it("indexes structures first and units after them", () => {
    const structureCount = STRUCTURE_COUNT;
    expect(DEFS.structure("yard")?.index).toBe(0);
    expect(DEFS.unit("grunt")?.index).toBe(structureCount);
    expect(DEFS.unit("hauler")?.index).toBe(structureCount + 1);
  });

  it("resolves an index back to its definition of the right kind", () => {
    const plant = DEFS.structure("plant");
    const hauler = DEFS.unit("hauler");
    expect(DEFS.structureAt(plant?.index ?? -1)?.id).toBe("plant");
    expect(DEFS.unitAt(hauler?.index ?? -1)?.id).toBe("hauler");
  });

  it("returns nothing for out of range, negative or wrong-kind indexes", () => {
    expect(DEFS.structureAt(-1)).toBeUndefined();
    expect(DEFS.structureAt(1000)).toBeUndefined();
    expect(DEFS.structureAt(STRUCTURE_COUNT)).toBeUndefined();
    expect(DEFS.unitAt(0)).toBeUndefined();
    expect(DEFS.unitAt(STRUCTURE_COUNT - 1)).toBeUndefined();
    expect(DEFS.unitAt(STRUCTURE_COUNT)?.id).toBe("grunt");
    expect(DEFS.unitAt(1000)).toBeUndefined();
  });

  it("does not mix structure and unit ids", () => {
    expect(DEFS.structure("grunt")).toBeUndefined();
    expect(DEFS.unit("plant")).toBeUndefined();
    expect(DEFS.faction("nobody")).toBeUndefined();
  });
});

describe("createDefLookup faction modifiers", () => {
  const red = DEFS.faction("red");
  if (!red) throw new Error("red");
  const withModifiers = (modifiers: Record<string, number>): (() => unknown) => {
    return () =>
      createDefLookup({
        factions: new Map([["red", { ...red, modifiers }]]),
        structures: new Map(),
        units: new Map(),
      });
  };

  it.each([
    ["a zero build speed", { buildSpeed: 0 }],
    ["a negative build speed", { buildSpeed: -1000 }],
    ["a build speed above the ceiling", { buildSpeed: MAX_PRODUCTION_MODIFIER + 1 }],
    ["a zero unit health", { unitHealth: 0 }],
    ["a unit health above the ceiling", { unitHealth: MAX_PRODUCTION_MODIFIER + 1 }],
    ["a negative unit cost", { unitCost: -1 }],
    ["a unit cost above the ceiling", { unitCost: MAX_PRODUCTION_MODIFIER + 1 }],
  ])("rejects %s", (_name, modifiers) => {
    expect(withModifiers(modifiers)).toThrow(/red.*modifier/);
  });

  it("accepts free units and the extremes of the allowed range", () => {
    expect(
      withModifiers({ buildSpeed: 1, unitHealth: MAX_PRODUCTION_MODIFIER, unitCost: 0 }),
    ).not.toThrow();
    expect(withModifiers({})).not.toThrow();
  });
});

describe("defsInIndexOrder", () => {
  it("is the order createDefLookup indexes by: structures then units, position is the index", () => {
    const structures = new Map([
      ["s1", { id: "s1" }],
      ["s2", { id: "s2" }],
    ]);
    const units = new Map([["u1", { id: "u1" }]]);
    const ordered = defsInIndexOrder(structures, units);
    expect(ordered.map((entry) => `${entry.kind}:${entry.def.id}`)).toEqual([
      "structure:s1",
      "structure:s2",
      "unit:u1",
    ]);
  });
});
