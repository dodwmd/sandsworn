import { describe, expect, it } from "vitest";
import { planEnemyCommands } from "../../src/ai/enemy";
import type { AiCommand, AiMemory } from "../../src/ai/types";
import { enemyWaves } from "../../src/data/enemyPlan";
import { LevelDefSchema } from "../../src/data/schema";
import levelData from "../../src/data/levels/level-01.json";
import { built, config, plan, snapshot, unit } from "./support/aiFixtures";
import { simulate } from "./support/aiWorld";

const economy = built("power", "refinery", "barracks", "factory");
const harvester = unit(46, "harvester", "harvesting");
const [wave] = config.waves;
const grace = config.graceTicks;
const full = [unit(41, "infantry"), unit(42, "infantry"), unit(43, "scout-buggy")];

function launched(units: ReturnType<typeof unit>[], tick: number, memory?: AiMemory): AiCommand[] {
  const snap = snapshot({ structures: economy, units: [harvester, ...units] });
  return plan(snap, config, tick, memory).filter((c) => c.type === "attackMove");
}

const send = (...unitIds: number[]): AiCommand => ({ type: "attackMove", unitIds, x: 11, y: 57 });

describe("wave launch with grace", () => {
  it("launches the full composition at the wave tick", () => {
    expect(launched(full, wave.tick)).toEqual([send(41, 42, 43)]);
  });

  it("launches the full composition long after the wave tick", () => {
    expect(launched(full, wave.tick + grace * 5)).toEqual([send(41, 42, 43)]);
  });

  it("holds a partial force before the grace ends", () => {
    for (const tick of [wave.tick, wave.tick + 1, wave.tick + grace - 1]) {
      expect(launched([full[0]], tick)).toEqual([]);
    }
  });

  it("launches a partial force exactly when the grace ends", () => {
    expect(launched([full[0], full[2]], wave.tick + grace)).toEqual([send(41, 43)]);
  });

  it("launches a partial force after the grace", () => {
    expect(launched([full[0]], wave.tick + grace + 1)).toEqual([send(41)]);
  });

  it("never launches with no idle unit, even after the grace", () => {
    const busy = [unit(41, "infantry", "busy"), unit(43, "scout-buggy", "busy")];
    expect(launched(busy, wave.tick + grace * 10)).toEqual([]);
    expect(launched([], wave.tick + grace * 10)).toEqual([]);
  });

  it("advances the memory by one for a partial launch", () => {
    const snap = snapshot({ structures: economy, units: [full[0]] });
    const run = planEnemyCommands(snap, config, wave.tick + grace, { launchedWaves: 0 });
    expect(run.memory).toEqual({ launchedWaves: 1 });
  });
});

describe("invalid launched wave memory", () => {
  const snap = snapshot({ structures: economy, units: [harvester, ...full] });

  it.each([-1, Number.NaN, 0.5, Number.POSITIVE_INFINITY, 99])(
    "sends nothing and keeps the memory for %s",
    (launchedWaves) => {
      const memory = { launchedWaves };
      const run = planEnemyCommands(snap, config, 90000, memory);
      expect(run.commands.filter((c) => c.type === "attackMove")).toEqual([]);
      expect(run.memory).toBe(memory);
    },
  );

  it.each([-1, Number.NaN, 0.5])("stocks nothing for %s", (launchedWaves) => {
    const empty = snapshot({ structures: economy, units: [harvester] });
    expect(plan(empty, config, 100, { launchedWaves })).toEqual([]);
  });
});

describe("level-01 wave 1 with units arriving one at a time", () => {
  const level = enemyWaves(LevelDefSchema.parse(levelData), "tessarine");
  const first = level[0];
  const run = (arrivalEvery: number): ReturnType<typeof simulate> =>
    simulate({
      until: first.tick + 1500,
      waves: level,
      arrivalEvery,
      producingFrom: first.tick,
    });

  it("goes out as one group of four when they arrive within the grace", () => {
    const world = run(100);
    expect(world.sent[0]).toEqual({
      tick: first.tick + 400,
      defs: ["infantry", "infantry", "scout-buggy", "scout-buggy"],
    });
  });

  it("goes out as a partial group exactly at the end of the grace otherwise", () => {
    const world = run(200);
    expect(world.sent[0]).toEqual({
      tick: first.tick + grace,
      defs: ["infantry", "infantry", "scout-buggy"],
    });
  });

  it("does not trickle the late arrival after the partial launch", () => {
    expect(run(200).sent).toHaveLength(1);
  });
});
