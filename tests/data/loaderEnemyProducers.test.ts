import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { patch, unit, type Raw, type RawData } from "./loaderFixtures";
import { problemsFor } from "./loaderHelpers";

const HAULER = "hauler";
const SURPLUS = { bankThreshold: 900, maxSpareUnits: 4 };

function patchEnemy(data: RawData, changes: Raw): void {
  const enemy = data.levels[0].enemy as Raw;
  patch(data.levels, 0, { enemy: { ...enemy, ...changes } });
}

function withHauler(data: RawData, producer: string): void {
  data.units.push(unit(HAULER, "infantry", 900, { producedBy: [producer] }));
  data.structures.forEach((structure, i) => {
    if (structure.id === producer) patch(data.structures, i, { produces: [HAULER] });
  });
  data.factions.forEach((_, i) => {
    patch(data.factions, i, { units: ["harvester", "trooper", HAULER] });
  });
}

function waveOf(...units: string[]): Raw[] {
  return [{ tick: 900, units }];
}

describe("enemy wave units need a producer", () => {
  it("rejects a wave unit whose producer is not in the build order", () => {
    expect(
      problemsFor((d) => {
        withHauler(d, "barracks");
        patchEnemy(d, { buildOrder: ["power"], waves: waveOf(HAULER) });
      }),
    ).toEqual([
      "levels[0].enemy.waves[0].units: 'hauler' has no producer in the build order or starting structures of 'ember'",
    ]);
  });

  it("accepts a wave unit whose producer is in the build order", () => {
    expect(
      problemsFor((d) => {
        withHauler(d, "barracks");
        patchEnemy(d, { buildOrder: ["power", "barracks"], waves: waveOf(HAULER) });
      }),
    ).toEqual([]);
  });

  it("accepts a wave unit that the starting yard produces", () => {
    expect(
      problemsFor((d) => {
        patchEnemy(d, { buildOrder: ["power"], waves: waveOf("trooper") });
      }),
    ).toEqual([]);
  });

  it("names each house that lacks a producer when the enemy is opposite", () => {
    const lists = { ash: ["power", "barracks"], ember: ["power"] };
    expect(
      problemsFor((d) => {
        withHauler(d, "barracks");
        patchEnemy(d, { faction: "opposite", buildOrder: lists, waves: waveOf(HAULER) });
      }),
    ).toEqual([
      "levels[0].enemy.waves[0].units: 'hauler' has no producer in the build order or starting structures of 'ember'",
    ]);
  });

  it("holds the surplus units to the same rule", () => {
    expect(
      problemsFor((d) => {
        withHauler(d, "barracks");
        patchEnemy(d, {
          buildOrder: ["power"],
          surplus: { ...SURPLUS, units: [HAULER] },
        });
      }),
    ).toEqual([
      "levels[0].enemy.surplus.units: 'hauler' has no producer in the build order or starting structures of 'ember'",
    ]);
  });

  it("rejects an unknown surplus unit", () => {
    expect(
      problemsFor((d) => {
        patchEnemy(d, { surplus: { ...SURPLUS, units: ["ghost"] } });
      }),
    ).toEqual(["levels[0].enemy.surplus.units: unknown unit 'ghost'"]);
  });
});

describe("shipped levels", () => {
  const data = loadGameData(rawGameContent);

  it("load with a producer for every wave and surplus unit of both houses", () => {
    expect(data.levels.size).toBeGreaterThan(0);
  });

  it("would reject the Meridian wave 3 bulwark tank without its slab works", () => {
    const raw = structuredClone(rawGameContent) as { levels: Raw[] };
    const enemy = raw.levels[0].enemy as { buildOrder: Record<string, string[]> };
    enemy.buildOrder.meridian = enemy.buildOrder.meridian.filter(
      (id) => id !== "meridian-slab-works",
    );
    expect(() => loadGameData(raw)).toThrow(/'meridian-bulwark-tank' has no producer/);
  });
});
