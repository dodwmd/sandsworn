import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { createUnitDefLookup } from "../../src/game/unitDefLookup";
import { defsInIndexOrder, EntityKind } from "../../src/sim/defs";

const data = loadGameData(rawGameContent);
const ordered = defsInIndexOrder(data.structures, data.units);
const indexOf = (id: string): number => ordered.findIndex((entry) => entry.def.id === id);
const lookup = createUnitDefLookup(data);

describe("createUnitDefLookup", () => {
  it("returns the unit def at the wire index", () => {
    expect(lookup(indexOf("harvester"), EntityKind.unit)?.id).toBe("harvester");
    expect(lookup(indexOf("medium-tank"), EntityKind.unit)?.id).toBe("medium-tank");
  });

  it("returns nothing for a structure index", () => {
    const structure = ordered.findIndex((entry) => entry.kind === "structure");
    expect(lookup(structure, EntityKind.structure)).toBeUndefined();
  });

  it("returns nothing when the kind does not match the index", () => {
    expect(lookup(indexOf("harvester"), EntityKind.structure)).toBeUndefined();
  });

  it("returns nothing for an out of range or negative index", () => {
    expect(lookup(ordered.length, EntityKind.unit)).toBeUndefined();
    expect(lookup(-1, EntityKind.unit)).toBeUndefined();
  });
});
