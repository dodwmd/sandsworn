import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";

const data = loadGameData(rawGameContent);
const wyrm = data.units.get("sandwyrm")?.wyrm;
if (!wyrm) throw new Error("shipped data has no sandwyrm");

const THOUSANDTHS = 1000;
const slowestHouseModifier = Math.min(
  ...[...data.factions.values()].map((house) => house.modifiers.unitSpeed),
);
const movers = [...data.units.values()].filter((unit) => unit.class !== "worm");

describe("sandwyrm speed in the unit speed scale", () => {
  it("shares the thousandths-of-a-tile-per-tick scale with unit speed", () => {
    expect(data.units.get("harvester")?.speed).toBe(80);
    expect(data.units.get("infantry")?.speed).toBe(60);
  });

  it("hunts slower than every unit", () => {
    for (const unit of movers) expect(wyrm.huntSpeed, unit.id).toBeLessThan(unit.speed);
  });

  it("hunts slower than every unit at the slowest house speed modifier", () => {
    for (const unit of movers) {
      const slowed = (unit.speed * slowestHouseModifier) / THOUSANDTHS;
      expect(wyrm.huntSpeed, unit.id).toBeLessThan(slowed);
    }
  });

  it("roams no faster than it hunts", () => {
    expect(wyrm.roamSpeed).toBeLessThanOrEqual(wyrm.huntSpeed);
  });
});
