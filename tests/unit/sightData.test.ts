import { describe, expect, it } from "vitest";
import units from "../../src/data/units.json";

const playerUnits = units.filter((unit) => unit.producedBy.length > 0);
const fliers = playerUnits.filter((unit) => unit.class === "air");
const walkers = playerUnits.filter((unit) => unit.class !== "air");

describe("shipped sight data", () => {
  it("has at least one player-buildable flier and one ground unit", () => {
    expect(fliers.length).toBeGreaterThan(0);
    expect(walkers.length).toBeGreaterThan(0);
  });

  it.each(fliers)("$id sees further than every player-buildable ground unit", (flier) => {
    for (const walker of walkers) {
      expect(flier.sight, `${flier.id} against ${walker.id}`).toBeGreaterThan(walker.sight);
    }
  });
});
