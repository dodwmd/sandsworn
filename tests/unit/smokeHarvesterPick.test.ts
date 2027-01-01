import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { createDefLookup } from "../../src/sim/defs";
import { harvestersAmong } from "../smoke/harvesterPick.ts";

const lookup = createDefLookup(loadGameData(rawGameContent));
const harvesterDef = lookup.unit("harvester")?.index ?? -1;
const otherUnitDef = lookup.unit("lifter")?.index ?? -1;

describe("harvestersAmong", () => {
  it("has two different unit defs to tell apart", () => {
    expect(harvesterDef).toBeGreaterThanOrEqual(0);
    expect(otherUnitDef).toBeGreaterThanOrEqual(0);
    expect(otherUnitDef).not.toBe(harvesterDef);
  });

  it("keeps only units whose def is a harvester def", () => {
    const units = [
      { id: 3, def: harvesterDef },
      { id: 4, def: otherUnitDef },
    ];
    expect(harvestersAmong(units, [harvesterDef])).toEqual([3]);
  });

  it("drops an id that another unit reused after its harvester died", () => {
    expect(harvestersAmong([{ id: 3, def: otherUnitDef }], [harvesterDef])).toEqual([]);
  });

  it("names nothing once every harvester is dead", () => {
    expect(harvestersAmong([], [harvesterDef])).toEqual([]);
  });

  it("names nothing while no harvester def has been seen", () => {
    expect(harvestersAmong([{ id: 3, def: harvesterDef }], [])).toEqual([]);
  });
});
