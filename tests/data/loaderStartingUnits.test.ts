import { describe, expect, it } from "vitest";
import { MAX_STARTING_UNITS_PER_SIDE } from "../../src/data/limits";
import { patch, unit, type Raw } from "./loaderFixtures";
import { problemsFor } from "./loaderHelpers";

function withUnits(player: Raw[], enemy: Raw[] = player): string[] {
  return problemsFor((d) => {
    patch(d.levels, 0, { startingUnits: { player, enemy } });
  });
}

const harvester = { role: "harvester", count: 1 };
const trooperRole = { role: "trooper", count: 3 };
const trooperId = { unit: "trooper", count: 2 };

describe("starting units checks", () => {
  it("accepts roles, explicit units and a harvester on each side", () => {
    expect(withUnits([harvester, trooperRole, trooperId])).toEqual([]);
  });

  it("rejects an unknown unit id", () => {
    expect(withUnits([harvester, { unit: "ghost", count: 1 }])).toEqual([
      "levels[0].startingUnits.player[1]: unit 'ghost' is not a unit",
      "levels[0].startingUnits.enemy[1]: unit 'ghost' is not a unit",
    ]);
  });

  it("rejects a structure id used as a unit", () => {
    expect(withUnits([harvester, { unit: "turret", count: 1 }], [harvester])).toEqual([
      "levels[0].startingUnits.player[1]: unit 'turret' is not a unit",
    ]);
  });

  it("rejects a unit that a house cannot field", () => {
    const problems = problemsFor((d) => {
      patch(d.factions, 0, { units: ["harvester"] });
      patch(d.levels, 0, {
        startingUnits: { player: [harvester, trooperId], enemy: [harvester] },
      });
    });
    expect(problems).toEqual([
      "levels[0].startingUnits.player[1]: unit 'trooper' is not fielded by faction 'ash'",
    ]);
  });

  it("rejects a role that a house has no unit for", () => {
    const problems = problemsFor((d) => {
      patch(d.factions, 1, { units: ["harvester"] });
      patch(d.levels, 0, {
        startingUnits: { player: [harvester, trooperRole], enemy: [harvester] },
      });
    });
    expect(problems).toEqual([
      "levels[0].startingUnits.player[1]: faction 'ember' has no unit for role 'trooper'",
    ]);
  });

  it("rejects a seat without a harvester", () => {
    expect(withUnits([harvester], [trooperRole])).toEqual([
      "levels[0].startingUnits.enemy: needs at least 1 harvester",
    ]);
  });

  it("accepts a seat exactly at the total cap", () => {
    const rest = MAX_STARTING_UNITS_PER_SIDE - 1;
    const full = [harvester, { ...trooperRole, count: rest - 1 }, { ...trooperId, count: 1 }];
    expect(withUnits(full, [harvester])).toEqual([]);
  });

  it("rejects a seat over the total cap", () => {
    const half = Math.ceil(MAX_STARTING_UNITS_PER_SIDE / 2);
    const big = [harvester, { ...trooperRole, count: half }, { ...trooperId, count: half }];
    const total = 1 + half * 2;
    expect(withUnits(big, [harvester])).toEqual([
      `levels[0].startingUnits.player: ${String(total)} units exceed the limit of ${String(MAX_STARTING_UNITS_PER_SIDE)}`,
    ]);
  });
});

describe("starting units checks per seat house", () => {
  const withEnemyFaction = (faction: string, houses: Raw[] = []): string[] =>
    problemsFor((d) => {
      houses.forEach((change, index) => {
        patch(d.factions, index, change);
      });
      patch(d.levels, 0, {
        enemy: { ...(d.levels[0].enemy as Raw), faction },
        startingUnits: { player: [harvester], enemy: [harvester, trooperRole] },
      });
    });

  it("checks the enemy seat against every house when the level says opposite", () => {
    expect(withEnemyFaction("opposite", [{}, { units: ["harvester"] }])).toEqual([
      "levels[0].startingUnits.enemy[1]: faction 'ember' has no unit for role 'trooper'",
    ]);
  });

  it("checks the enemy seat against the named house only", () => {
    expect(withEnemyFaction("ember", [{ units: ["harvester"] }, {}])).toEqual([]);
    expect(withEnemyFaction("ember", [{}, { units: ["harvester"] }])).toEqual([
      "levels[0].startingUnits.enemy[1]: faction 'ember' has no unit for role 'trooper'",
    ]);
  });

  it("rejects an opposite enemy seat without a harvester", () => {
    const problems = problemsFor((d) => {
      patch(d.levels, 0, {
        enemy: { ...(d.levels[0].enemy as Raw), faction: "opposite" },
        startingUnits: { player: [harvester], enemy: [trooperRole] },
      });
    });
    expect(problems).toEqual(["levels[0].startingUnits.enemy: needs at least 1 harvester"]);
  });
});

describe("starting unit cap of 24", () => {
  it("accepts 24 units on a side and rejects 25", () => {
    const twentyFour = [{ role: "harvester", count: 24 }];
    expect(withUnits(twentyFour, [harvester])).toEqual([]);
    expect(
      withUnits(
        [
          { role: "harvester", count: 12 },
          { ...trooperRole, count: 13 },
        ],
        [harvester],
      ),
    ).toEqual(["levels[0].startingUnits.player: 25 units exceed the limit of 24"]);
  });
});

describe("starting units checks with a house-only harvester", () => {
  it("needs a harvester for every house that can take the seat", () => {
    const problems = problemsFor((d) => {
      d.units.push(unit("harvester-b", "harvester", 650, { harvest: { capacity: 700, rate: 3 } }));
      patch(d.factions, 1, { units: ["harvester", "trooper", "harvester-b"] });
      patch(d.levels, 0, {
        startingUnits: { player: [{ unit: "harvester-b", count: 1 }], enemy: [harvester] },
      });
    });
    expect(problems).toEqual([
      "levels[0].startingUnits.player[0]: unit 'harvester-b' is not fielded by faction 'ash'",
      "levels[0].startingUnits.player: needs at least 1 harvester",
    ]);
  });
});
