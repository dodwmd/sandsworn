import { describe, expect, it } from "vitest";
import { enemyBuildOrder, enemyWaves, resolveEnemyFaction } from "../../src/data/enemyPlan";
import { LevelDefSchema, type LevelDef } from "../../src/data/schema";
import { level, type Raw } from "./loaderFixtures";

const HOUSES = ["meridian", "tessarine"];

function levelWithEnemy(extra: Raw): LevelDef {
  const base = level("l1", []).enemy as Raw;
  return LevelDefSchema.parse({ ...level("l1", []), enemy: { ...base, ...extra } });
}

describe("resolveEnemyFaction", () => {
  const opposite = levelWithEnemy({ faction: "opposite" });

  it("returns the house the player did not pick", () => {
    expect(resolveEnemyFaction(opposite, "meridian", HOUSES)).toBe("tessarine");
    expect(resolveEnemyFaction(opposite, "tessarine", HOUSES)).toBe("meridian");
  });

  it("returns a named faction whatever the player picked", () => {
    const named = levelWithEnemy({ faction: "meridian" });
    expect(resolveEnemyFaction(named, "meridian", HOUSES)).toBe("meridian");
    expect(resolveEnemyFaction(named, "tessarine", HOUSES)).toBe("meridian");
  });

  it("does not depend on roster order", () => {
    expect(resolveEnemyFaction(opposite, "meridian", [...HOUSES].reverse())).toBe("tessarine");
  });

  it("throws when the player faction is not in the roster", () => {
    expect(() => resolveEnemyFaction(opposite, "nobody", HOUSES)).toThrow(
      "player faction 'nobody' is not in the roster",
    );
  });

  it.each([[["meridian"]], [["meridian", "tessarine", "third"]]])(
    "throws when the opposite house is not unique (%j)",
    (roster) => {
      expect(() => resolveEnemyFaction(opposite, "meridian", roster)).toThrow(
        "'opposite' needs exactly one other faction",
      );
    },
  );
});

describe("enemyBuildOrder", () => {
  it("returns a shared list for every faction", () => {
    const shared = levelWithEnemy({ buildOrder: ["power", "turret"] });
    expect(enemyBuildOrder(shared, "ash")).toEqual(["power", "turret"]);
    expect(enemyBuildOrder(shared, "ember")).toEqual(["power", "turret"]);
  });

  it("picks the entry of the faction", () => {
    const split = levelWithEnemy({ buildOrder: { ash: ["power"], ember: ["turret"] } });
    expect(enemyBuildOrder(split, "ember")).toEqual(["turret"]);
  });

  it("throws when the faction has no entry", () => {
    const split = levelWithEnemy({ buildOrder: { ash: ["power"] } });
    expect(() => enemyBuildOrder(split, "ember")).toThrow("no build order for faction 'ember'");
  });
});

describe("inherited property names", () => {
  it("is no build order for a faction named like an Object property", () => {
    const split = levelWithEnemy({ buildOrder: { ash: ["power"] } });
    expect(() => enemyBuildOrder(split, "constructor")).toThrow(
      "no build order for faction 'constructor'",
    );
  });

  it("has no wave units for a faction named like an Object property", () => {
    const split = levelWithEnemy({ waves: [{ tick: 10, units: { ash: ["trooper"] } }] });
    expect(() => enemyWaves(split, "constructor")).toThrow("no units for faction 'constructor'");
  });
});

describe("enemyWaves", () => {
  it("keeps shared units and ticks", () => {
    const shared = levelWithEnemy({ waves: [{ tick: 10, units: ["trooper"] }] });
    expect(enemyWaves(shared, "ash")).toEqual([{ tick: 10, units: ["trooper"] }]);
  });

  it("picks the units of the faction per wave and keeps the ticks", () => {
    const split = levelWithEnemy({
      waves: [
        { tick: 10, units: { ash: ["trooper"], ember: ["harvester"] } },
        { tick: 20, units: ["trooper", "trooper"] },
      ],
    });
    expect(enemyWaves(split, "ember")).toEqual([
      { tick: 10, units: ["harvester"] },
      { tick: 20, units: ["trooper", "trooper"] },
    ]);
  });

  it("throws when a wave has no units for the faction", () => {
    const split = levelWithEnemy({ waves: [{ tick: 10, units: { ash: ["trooper"] } }] });
    expect(() => enemyWaves(split, "ember")).toThrow("no units for faction 'ember'");
  });
});
