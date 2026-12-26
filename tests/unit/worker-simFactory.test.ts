import { describe, expect, it } from "vitest";
import type { LevelDef } from "../../src/data/schema";
import { createSimFromInit, createSimFromLevel } from "../../src/worker/simFactory";

describe("createSimFromInit", () => {
  it("builds a world sized from the level with one player per faction", () => {
    const sim = createSimFromInit({
      type: "init",
      level: "level-01",
      factions: ["house-a", "house-b"],
      seed: 5,
    });
    expect(sim.world.grid.width).toBe(96);
    expect(sim.world.grid.height).toBe(96);
    expect(sim.world.players.map((p) => [p.id, p.factionId, p.isAI])).toEqual([
      [0, "house-a", false],
      [1, "house-b", true],
    ]);
    expect(sim.world.players[0]?.supplies).toBe(2000);
  });

  it("rejects an unknown level", () => {
    expect(() =>
      createSimFromInit({ type: "init", level: "nope", factions: ["a"], seed: 1 }),
    ).toThrow("unknown level 'nope'");
  });

  it("copies the level tiles into the grid", () => {
    const level = {
      id: "tiny",
      startingSupplies: 0,
      map: { width: 2, height: 1, tiles: ["sand", "rock"] },
    } as LevelDef;
    const sim = createSimFromLevel(
      { type: "init", level: "tiny", factions: ["a"], seed: 1 },
      level,
    );
    expect([sim.world.grid.terrain(0, 0), sim.world.grid.terrain(1, 0)]).toEqual(["sand", "rock"]);
  });

  it("rejects a generated map until a generator exists", () => {
    const generated = {
      id: "gen",
      startingSupplies: 0,
      map: { width: 4, height: 4, generator: "dunes", seed: 1 },
    } as LevelDef;
    expect(() =>
      createSimFromLevel({ type: "init", level: "gen", factions: ["a"], seed: 1 }, generated),
    ).toThrow("level 'gen' uses a generated map");
  });
});
