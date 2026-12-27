import { describe, expect, it } from "vitest";
import type { LoggedCommand } from "../../src/sim/commands";
import { hashWorld } from "../../src/sim/hash";
import type { Sim } from "../../src/sim/tick";
import { createSimFromInit } from "../../src/worker/simFactory";

const TICKS = 700;
const TEST_TIMEOUT_MS = 60_000;
const init = {
  type: "init",
  level: "level-01",
  factions: ["meridian", "tessarine"],
  seed: 5,
} as const;

const humanScript: LoggedCommand[] = [
  { tick: 3, player: 0, command: { type: "queueStructure", player: 0, structureId: "power" } },
  { tick: 400, player: 0, command: { type: "queueStructure", player: 0, structureId: "power" } },
];

interface Played {
  sim: Sim;
  hashes: string[];
  rejections: number;
}

function play(log: readonly LoggedCommand[]): Played {
  const sim = createSimFromInit(init);
  const hashes: string[] = [];
  let rejections = 0;
  for (let tick = 0; tick < TICKS; tick++) {
    for (const entry of log.filter((candidate) => candidate.tick === tick)) {
      sim.submit(entry.command, entry.player);
    }
    for (const event of sim.step()) if (event.type === "commandRejected") rejections++;
    hashes.push(hashWorld(sim.world));
  }
  return { sim, hashes, rejections };
}

describe("replaying a battle that has an AI seat", () => {
  const original = play(humanScript);

  it("records only what came from outside, so the log is a replayable script", () => {
    expect(original.sim.log.every((entry) => entry.player === 0)).toBe(true);
    expect(original.sim.log.map((entry) => entry.tick)).toEqual([3, 400]);
    expect(original.sim.generatedLog.length).toBeGreaterThan(3);
  });

  it(
    "replays the recorded log into a fresh sim with equal hashes at every tick",
    () => {
      const replay = play(original.sim.log);
      expect(replay.hashes).toEqual(original.hashes);
      expect(replay.sim.generatedLog).toEqual(original.sim.generatedLog);
      expect(replay.rejections).toBe(original.rejections);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "diverges when a command is missing from the log",
    () => {
      const replay = play(original.sim.log.slice(1));
      expect(replay.hashes).not.toEqual(original.hashes);
    },
    TEST_TIMEOUT_MS,
  );
});
