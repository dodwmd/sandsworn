import { describe, expect, it } from "vitest";
import type { LoggedCommand } from "../../src/sim/commands";
import { runEnemyAi } from "./support/enemyAiScenario";

const SEED = 31;
const ENEMY = 1;

const queue = (tick: number, structureId: string): LoggedCommand => ({
  tick,
  player: ENEMY,
  command: { type: "queueStructure", player: ENEMY, structureId },
});

const place = (tick: number, structureId: string, x: number, y: number): LoggedCommand => ({
  tick,
  player: ENEMY,
  command: { type: "placeStructure", player: ENEMY, structureId, x, y },
});

describe("enemy AI through createSimFromLevel", () => {
  it("a tessarine enemy queues, finishes and places a power plant, then queues a refinery", () => {
    const run = runEnemyAi(["meridian", "tessarine"], SEED);
    expect(run.generatedLog).toEqual([
      queue(1, "power"),
      place(201, "power", 13, 5),
      queue(221, "refinery"),
    ]);
    expect(run.events).toEqual([
      { tick: 191, event: { type: "structureReady", itemId: 0, player: 1 } },
    ]);
    expect(run.structuresOf(ENEMY)).toEqual([
      { defId: "yard", x: 13, y: 7 },
      { defId: "power", x: 13, y: 5 },
    ]);
  });

  it("a meridian enemy follows its own pace: slower build, later placement", () => {
    const run = runEnemyAi(["tessarine", "meridian"], SEED);
    expect(run.generatedLog).toEqual([
      queue(1, "power"),
      place(221, "power", 13, 5),
      queue(241, "refinery"),
    ]);
    expect(run.events).toEqual([
      { tick: 211, event: { type: "structureReady", itemId: 0, player: 1 } },
    ]);
  });

  it("the human seat is untouched and nothing the AI sent was rejected", () => {
    const run = runEnemyAi(["meridian", "tessarine"], SEED);
    expect(run.generatedLog.some((entry) => entry.player !== ENEMY)).toBe(false);
    expect(run.events.some(({ event }) => event.type === "commandRejected")).toBe(false);
    expect(run.structuresOf(0)).toEqual([{ defId: "yard", x: 3, y: 5 }]);
  });

  it("replays to identical commands and per-tick hashes from the same seed", () => {
    const first = runEnemyAi(["meridian", "tessarine"], SEED);
    const second = runEnemyAi(["meridian", "tessarine"], SEED);
    expect(second.generatedLog).toEqual(first.generatedLog);
    expect(second.hashes).toEqual(first.hashes);
  });

  it("the AI draws no randomness: a different seed changes no command", () => {
    const first = runEnemyAi(["meridian", "tessarine"], SEED);
    const other = runEnemyAi(["meridian", "tessarine"], SEED + 1);
    expect(other.generatedLog).toEqual(first.generatedLog);
  });
});
