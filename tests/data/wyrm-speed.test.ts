import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { createDefLookup } from "../../src/sim/defs";
import { defSpeedTable } from "../../src/sim/unitSpeeds";
import { wyrmParamsOf, wyrmTable } from "../../src/sim/wyrmParams";

const data = loadGameData(rawGameContent);
const wyrm = data.units.get("sandwyrm")?.wyrm;
if (!wyrm) throw new Error("shipped data has no sandwyrm");

const THOUSANDTHS = 1000;
const slowestHouseModifier = Math.min(
  ...[...data.factions.values()].map((house) => house.modifiers.unitSpeed),
);
const movers = [...data.units.values()].filter((unit) => unit.class !== "worm");

describe("sandwyrm speed in the unit speed scale", () => {
  it("turns the same thousandths into the same fixed-point speed for a unit and a wyrm", () => {
    const harvester = data.units.get("harvester");
    if (!harvester) throw new Error("shipped data has no harvester");
    const tables = {
      ...data,
      units: new Map(data.units).set("harvester", { ...harvester, speed: wyrm.huntSpeed }),
    };
    const lookup = createDefLookup(tables);
    const unitSpeed = defSpeedTable(tables, lookup)[lookup.unit("harvester")?.index ?? -1];
    const wyrmSpeed = wyrmParamsOf(wyrmTable(tables), lookup.unit("sandwyrm")?.index ?? -1);
    expect(unitSpeed).toBeGreaterThan(0);
    expect(wyrmSpeed?.huntSpeed).toBe(unitSpeed);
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
