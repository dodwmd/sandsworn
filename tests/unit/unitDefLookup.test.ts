import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { createUnitDefLookup } from "../../src/game/unitDefLookup";
import { EntityKind } from "../../src/sim/defs";
import { defIndexOf } from "./support/defIndex";

const data = loadGameData(rawGameContent);
const DEF_COUNT = data.structures.size + data.units.size;
const lookup = createUnitDefLookup(data);

describe("createUnitDefLookup", () => {
  it("returns the unit def at the wire index", () => {
    expect(lookup(defIndexOf(data, "harvester"), EntityKind.unit)?.id).toBe("harvester");
    expect(lookup(defIndexOf(data, "medium-tank"), EntityKind.unit)?.id).toBe("medium-tank");
  });

  it("returns nothing for a structure index", () => {
    const structure = defIndexOf(data, [...data.structures.keys()][0]);
    expect(lookup(structure, EntityKind.structure)).toBeUndefined();
  });

  it("returns nothing when the kind does not match the index", () => {
    expect(lookup(defIndexOf(data, "harvester"), EntityKind.structure)).toBeUndefined();
  });

  it("returns nothing for an out of range or negative index", () => {
    expect(lookup(DEF_COUNT, EntityKind.unit)).toBeUndefined();
    expect(lookup(-1, EntityKind.unit)).toBeUndefined();
  });
});
