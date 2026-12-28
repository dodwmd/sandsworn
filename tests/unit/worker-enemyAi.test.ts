import { describe, expect, it } from "vitest";
import { createSimFromInit } from "../../src/worker/simFactory";

const init = {
  type: "init",
  level: "level-01",
  factions: ["tessarine", "meridian"],
  seed: 5,
} as const;

describe("createSimFromInit enemy AI", () => {
  it("runs the AI of seat 1, so its first command lands on the second tick", () => {
    const sim = createSimFromInit(init);
    sim.step();
    expect(sim.generatedLog).toEqual([]);
    sim.step();
    expect(sim.generatedLog).toEqual([
      {
        tick: 1,
        player: 1,
        command: { type: "queueStructure", player: 1, structureId: "barracks" },
      },
    ]);
  });

  it("starts no AI for a single seat", () => {
    const sim = createSimFromInit({ ...init, factions: ["tessarine"] });
    sim.step();
    sim.step();
    expect(sim.generatedLog).toEqual([]);
  });
});
