import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { createStructureDefLookup } from "../../src/game/structureDefLookup";
import { EntityKind } from "../../src/sim/defs";
import { defIndexOf } from "./support/defIndex";

const data = loadGameData(rawGameContent);
const lookup = createStructureDefLookup(data);
const unitId = "medium-tank";

describe("createStructureDefLookup", () => {
  it("finds a structure by its def index and entity kind", () => {
    const index = defIndexOf(data, "refinery");
    expect(lookup(index, EntityKind.structure)).toBe(data.structures.get("refinery"));
  });

  it("finds nothing for a unit def index", () => {
    const index = defIndexOf(data, unitId);
    expect(lookup(index, EntityKind.structure)).toBeUndefined();
  });

  it("finds nothing for a unit entity kind", () => {
    const index = defIndexOf(data, "refinery");
    expect(lookup(index, EntityKind.unit)).toBeUndefined();
  });

  it("finds nothing for a negative or unknown index", () => {
    expect(lookup(-1, EntityKind.structure)).toBeUndefined();
    expect(lookup(100000, EntityKind.structure)).toBeUndefined();
  });

  it("never wraps a negative index round to the last def", () => {
    const structuresOnly = createStructureDefLookup({
      structures: data.structures,
      units: new Map(),
    });
    expect(structuresOnly(-1, EntityKind.structure)).toBeUndefined();
  });
});
