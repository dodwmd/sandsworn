import { describe, expect, it } from "vitest";
import { enemyBuildOrder, enemyWaves } from "../../src/data/enemyPlan";
import { enemyConfigFor } from "../../src/sim/enemy/enemyAiConfig";
import type { GameData } from "../../src/data/loader";
import { aiLevel, data } from "./support/enemyAiFixture";

const config = enemyConfigFor(data, aiLevel, "tessarine");

function factionList(id: string, key: "structures" | "units"): string[] {
  return data.factions.get(id)?.[key] ?? [];
}

describe("enemyConfigFor", () => {
  it("limits structures to the enemy house list, in its order", () => {
    expect(config.structures.map((s) => s.id)).toEqual(factionList("tessarine", "structures"));
    expect(config.structures.map((s) => s.id)).not.toContain("meridian-slab-works");
  });

  it("limits units to the enemy house list, in its order", () => {
    expect(config.units.map((u) => u.id)).toEqual(factionList("tessarine", "units"));
    expect(config.units.map((u) => u.id)).not.toContain("meridian-bulwark-tank");
  });

  it("takes the build order and waves of the enemy house", () => {
    expect(config.buildOrder).toEqual(enemyBuildOrder(aiLevel, "tessarine"));
    expect(config.buildOrder).toContain("tessarine-dust-sail");
    expect(config.waves).toEqual(enemyWaves(aiLevel, "tessarine"));
  });

  it("targets the player start and keeps the level grace", () => {
    expect(config.attackTarget).toEqual(aiLevel.playerStart);
    expect(config.graceTicks).toBe(aiLevel.enemy.waveGraceTicks);
  });

  it("selects the other house when asked for it", () => {
    const meridian = enemyConfigFor(data, aiLevel, "meridian");
    expect(meridian.structures.map((s) => s.id)).toContain("meridian-slab-works");
    expect(meridian.structures.map((s) => s.id)).not.toContain("tessarine-dust-sail");
  });

  it("rejects a house the game data does not define", () => {
    expect(() => enemyConfigFor(data, aiLevel, "ghosts")).toThrow("unknown faction 'ghosts'");
  });

  it("rejects a house that lists a structure or unit the data lacks", () => {
    const faction = data.factions.get("tessarine");
    if (!faction) throw new Error("tessarine missing");
    const broken = (key: "structures" | "units"): GameData => ({
      ...data,
      factions: new Map(data.factions).set("tessarine", {
        ...faction,
        [key]: [...faction[key], "phantom"],
      }),
    });
    expect(() => enemyConfigFor(broken("structures"), aiLevel, "tessarine")).toThrow(
      "unknown structure 'phantom'",
    );
    expect(() => enemyConfigFor(broken("units"), aiLevel, "tessarine")).toThrow(
      "unknown unit 'phantom'",
    );
  });

  it("follows the order of the house list, not the data order", () => {
    const faction = data.factions.get("tessarine");
    if (!faction) throw new Error("tessarine missing");
    const reversed = {
      ...faction,
      structures: [...faction.structures].reverse(),
      units: [...faction.units].reverse(),
    };
    const flipped = { ...data, factions: new Map(data.factions).set("tessarine", reversed) };
    const flippedConfig = enemyConfigFor(flipped, aiLevel, "tessarine");
    expect(flippedConfig.structures.map((s) => s.id)).toEqual(reversed.structures);
    expect(flippedConfig.units.map((u) => u.id)).toEqual(reversed.units);
  });
});
