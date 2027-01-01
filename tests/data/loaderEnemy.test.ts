import { describe, expect, it } from "vitest";
import { loadGameData } from "../../src/data/loader";
import { patch, validData, type Raw, type RawData } from "./loaderFixtures";
import { expectProblem, problemsFor } from "./loaderHelpers";

function patchEnemy(data: RawData, changes: Raw): void {
  const enemy = data.levels[0].enemy as Raw;
  patch(data.levels, 0, { enemy: { ...enemy, ...changes } });
}

function loadsWith(changes: Raw): boolean {
  const data = validData();
  patchEnemy(data, changes);
  try {
    loadGameData(data);
  } catch {
    return false;
  }
  return true;
}

describe("enemy faction", () => {
  it("accepts the literal opposite without a faction named opposite", () => {
    expect(loadsWith({ faction: "opposite" })).toBe(true);
  });

  it("still rejects an unknown named faction", () => {
    expectProblem((d) => {
      patchEnemy(d, { faction: "ghost" });
    }, "levels[0].enemy.faction: unknown faction 'ghost'");
  });
});

describe("opposite needs exactly two houses", () => {
  const houseAt = (id: string): Raw => ({ ...validData().factions[0], id });

  it.each<[string, (d: RawData) => void, number]>([
    [
      "a roster of one",
      (d) => {
        d.factions.splice(1);
      },
      0,
    ],
    [
      "a roster of three",
      (d) => {
        d.factions.push(houseAt("dust"));
      },
      2,
    ],
  ])("rejects %s", (_name, reshape, found) => {
    expect(
      problemsFor((d) => {
        patchEnemy(d, { faction: "opposite" });
        reshape(d);
      }),
    ).toContain(
      `levels[0].enemy.faction: 'opposite' needs exactly one other faction, found ${String(found)}`,
    );
  });
});

describe("enemy build order per faction", () => {
  it.each<[string, Raw]>([
    [
      "accepts an entry for each house when the enemy is opposite",
      { faction: "opposite", buildOrder: { ash: ["power"], ember: ["power", "turret"] } },
    ],
    [
      "needs only the named faction covered",
      { faction: "ember", buildOrder: { ember: ["power"] } },
    ],
  ])("%s", (_name, changes) => {
    expect(loadsWith(changes)).toBe(true);
  });

  it.each<[string, Raw, string[]]>([
    [
      "needs every house covered when the enemy is opposite",
      { ash: ["power"] },
      ["levels[0].enemy.buildOrder: no entry for faction 'ember'"],
    ],
    [
      "reports every house when the build order is empty and the enemy is opposite",
      {},
      [
        "levels[0].enemy.buildOrder: no entry for faction 'ash'",
        "levels[0].enemy.buildOrder: no entry for faction 'ember'",
      ],
    ],
    [
      "reports the first house when only the last has a build order",
      { ember: ["power"] },
      ["levels[0].enemy.buildOrder: no entry for faction 'ash'"],
    ],
  ])("%s", (_name, buildOrder, messages) => {
    expect(
      problemsFor((d) => {
        patchEnemy(d, { faction: "opposite", buildOrder });
      }),
    ).toEqual(messages);
  });

  it("rejects a key that is not a faction", () => {
    expectProblem((d) => {
      patchEnemy(d, { buildOrder: { ember: ["power"], ghost: ["power"] } });
    }, "levels[0].enemy.buildOrder.ghost: unknown faction 'ghost'");
  });

  it.each<[string, Raw | string[], string]>([
    [
      "reports an unknown structure under its faction",
      { ash: ["nope"], ember: ["power"] },
      "levels[0].enemy.buildOrder.ash: unknown structure 'nope'",
    ],
    [
      "reports an unknown structure in a shared list at the list path",
      ["nope"],
      "levels[0].enemy.buildOrder: unknown structure 'nope'",
    ],
  ])("%s", (_name, buildOrder, message) => {
    expect(
      problemsFor((d) => {
        patchEnemy(d, { faction: "opposite", buildOrder });
      }),
    ).toEqual([message]);
  });
});

describe("enemy waves per faction", () => {
  it.each<[string, Raw]>([
    [
      "accepts units per house",
      {
        faction: "opposite",
        waves: [{ tick: 20, units: { ash: ["trooper"], ember: ["trooper"] } }],
      },
    ],
    [
      "accepts an empty wave list for a house",
      { faction: "opposite", waves: [{ tick: 20, units: { ash: ["trooper"], ember: [] } }] },
    ],
  ])("%s", (_name, changes) => {
    expect(loadsWith(changes)).toBe(true);
  });

  it.each<[string, Raw, string]>([
    [
      "needs every house covered in each wave when the enemy is opposite",
      { ash: ["trooper"] },
      "levels[0].enemy.waves[0].units: no entry for faction 'ember'",
    ],
    [
      "reports the first house when only the last has wave units",
      { ember: ["trooper"] },
      "levels[0].enemy.waves[0].units: no entry for faction 'ash'",
    ],
  ])("%s", (_name, units, message) => {
    expect(
      problemsFor((d) => {
        patchEnemy(d, { faction: "opposite", waves: [{ tick: 20, units }] });
      }),
    ).toEqual([message]);
  });

  it("reports an unknown unit under its faction", () => {
    expect(
      problemsFor((d) => {
        patchEnemy(d, {
          faction: "ember",
          waves: [{ tick: 20, units: { ember: ["nope"] } }],
        });
      }),
    ).toEqual(["levels[0].enemy.waves[0].units.ember: unknown unit 'nope'"]);
  });

  it("reports an unknown unit in a shared list at the list path", () => {
    expect(
      problemsFor((d) => {
        patchEnemy(d, { waves: [{ tick: 20, units: ["nope"] }] });
      }),
    ).toEqual(["levels[0].enemy.waves[0].units: unknown unit 'nope'"]);
  });
});
