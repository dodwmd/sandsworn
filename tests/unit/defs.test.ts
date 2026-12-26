import { describe, expect, it } from "vitest";
import { DEFS } from "./support/productionFixture";

describe("createDefLookup", () => {
  it("indexes structures first and units after them", () => {
    const structureCount = ["yard", "plant", "works", "blue-only", "tap"].length;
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
    expect(DEFS.unitAt(0)).toBeUndefined();
    expect(DEFS.unitAt(1000)).toBeUndefined();
  });

  it("does not mix structure and unit ids", () => {
    expect(DEFS.structure("grunt")).toBeUndefined();
    expect(DEFS.unit("plant")).toBeUndefined();
    expect(DEFS.faction("nobody")).toBeUndefined();
  });
});
