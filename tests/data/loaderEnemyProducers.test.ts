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

function problemsWithHauler(changes: Raw): string[] {
  return problemsFor((d) => {
    withHauler(d, "barracks");
    patchEnemy(d, changes);
  });
}

function problemsWithoutHauler(changes: Raw): string[] {
  return problemsFor((d) => {
    patchEnemy(d, changes);
  });
}

describe("enemy wave units need a producer", () => {
  it.each<[string, Raw, string[]]>([
    [
      "rejects a wave unit whose producer is not in the build order",
      { buildOrder: ["power"], waves: waveOf(HAULER) },
      [
        "levels[0].enemy.waves[0].units: 'hauler' has no producer in the build order or starting structures of 'ember'",
      ],
    ],
    [
      "names each house that lacks a producer when the enemy is opposite",
      {
        faction: "opposite",
        buildOrder: { ash: ["power", "barracks"], ember: ["power"] },
        waves: waveOf(HAULER),
      },
      [
        "levels[0].enemy.waves[0].units: 'hauler' has no producer in the build order or starting structures of 'ember'",
      ],
    ],
    [
      "holds the surplus units to the same rule",
      { buildOrder: ["power"], surplus: { ...SURPLUS, units: [HAULER] } },
      [
        "levels[0].enemy.surplus.units: 'hauler' has no producer in the build order or starting structures of 'ember'",
      ],
    ],
    [
      "accepts a wave unit whose producer is in the build order",
      { buildOrder: ["power", "barracks"], waves: waveOf(HAULER) },
      [],
    ],
  ])("with a hauler: %s", (_name, changes, messages) => {
    expect(problemsWithHauler(changes)).toEqual(messages);
  });

  it.each<[string, Raw, string[]]>([
    [
      "accepts a wave unit that the starting yard produces",
      { buildOrder: ["power"], waves: waveOf("trooper") },
      [],
    ],
    [
      "rejects an unknown surplus unit",
      { surplus: { ...SURPLUS, units: ["ghost"] } },
      ["levels[0].enemy.surplus.units: unknown unit 'ghost'"],
    ],
  ])("without a hauler: %s", (_name, changes, messages) => {
    expect(problemsWithoutHauler(changes)).toEqual(messages);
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
