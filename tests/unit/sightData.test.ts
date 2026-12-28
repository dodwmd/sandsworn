import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { createDefLookup } from "../../src/sim/defs";
import { sightTable } from "../../src/sim/sight";

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);
const tiles = sightTable(data);

const playerUnits = [...data.units.values()].filter((unit) => unit.producedBy.length > 0);
const fliers = playerUnits.filter((unit) => unit.class === "air");
const walkers = playerUnits.filter((unit) => unit.class !== "air");

function seenTiles(unitId: string): number {
  const entry = defs.unit(unitId);
  if (!entry) throw new Error(`no unit '${unitId}'`);
  return tiles[entry.index];
}

describe("shipped sight data", () => {
  it("has at least one player-buildable flier and one ground unit", () => {
    expect(fliers.length).toBeGreaterThan(0);
    expect(walkers.length).toBeGreaterThan(0);
  });

  it.each(fliers)("$id sees further than every player-buildable ground unit", (flier) => {
    for (const walker of walkers) {
      expect(seenTiles(flier.id), `${flier.id} against ${walker.id}`).toBeGreaterThan(
        seenTiles(walker.id),
      );
    }
  });
});
