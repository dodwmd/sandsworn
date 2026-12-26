import { describe, expect, it } from "vitest";
import { planEnemyCommands } from "../../src/ai/enemy";
import { EMPTY_AI_MEMORY, type AiMemory } from "../../src/ai/types";
import { enemyWaves } from "../../src/data/enemyPlan";
import { LevelDefSchema } from "../../src/data/schema";
import levelData from "../../src/data/levels/level-01.json";
import { built, config, plan, snapshot, unit } from "./support/aiFixtures";
import { simulate } from "./support/aiWorld";

const level01 = enemyWaves(LevelDefSchema.parse(levelData), "tessarine");
const harvester = unit(46, "harvester", "harvesting");
const economy = built("power", "refinery", "barracks", "factory");
const [first, second, third] = level01;

describe("wave memory", () => {
  it("records a launched wave and does not launch it again", () => {
    const snap = snapshot({ structures: economy, units: [harvester, unit(41, "infantry")] });
    const run = planEnemyCommands(snap, config, 1200, EMPTY_AI_MEMORY);
    expect(run.memory).toEqual({ launchedWaves: 1 });
    expect(plan(snap, config, 1201, run.memory).filter((c) => c.type === "attackMove")).toEqual([]);
  });

  it("keeps the memory unchanged when nothing launched", () => {
    const snap = snapshot({ structures: economy });
    expect(planEnemyCommands(snap, config, 600, EMPTY_AI_MEMORY).memory).toBe(EMPTY_AI_MEMORY);
  });

  it("does not mutate the memory and keeps it JSON-safe", () => {
    const snap = snapshot({ structures: economy, units: [harvester, unit(41, "infantry")] });
    const memory: AiMemory = { launchedWaves: 0 };
    const next = planEnemyCommands(snap, config, 1200, memory).memory;
    expect(memory).toEqual({ launchedWaves: 0 });
    expect(JSON.parse(JSON.stringify(next))).toEqual(next);
  });

  it("emits no attack after the final wave has launched", () => {
    const snap = snapshot({ structures: economy, units: [harvester, unit(41, "infantry")] });
    const done = { launchedWaves: config.waves.length };
    for (const tick of [1300, 1301, 90000]) {
      expect(plan(snap, config, tick, done)).toEqual([]);
    }
  });

  it("keeps the economy running after the final wave", () => {
    const snap = snapshot({ structures: built("power") });
    const commands = plan(snap, config, 90000, { launchedWaves: config.waves.length });
    expect(commands).toEqual([{ type: "queueStructure", player: 2, structureId: "refinery" }]);
  });

  it("holds the units left over by a short launch for the next wave", () => {
    const snap = snapshot({ structures: economy, units: [harvester, unit(41, "infantry")] });
    const run = planEnemyCommands(snap, config, 1200, EMPTY_AI_MEMORY);
    const later = snapshot({
      structures: economy,
      units: [unit(42, "infantry"), unit(43, "scout-buggy")],
    });
    expect(plan(later, config, 1300, run.memory).filter((c) => c.type === "attackMove")).toEqual(
      [],
    );
  });

  it("launches waves one at a time when several are overdue", () => {
    const snap = snapshot({
      structures: economy,
      units: [unit(41, "infantry"), unit(47, "medium-tank")],
    });
    const late = plan(snap, config, 5000).filter((c) => c.type === "attackMove");
    expect(late).toEqual([{ type: "attackMove", unitIds: [41], x: 11, y: 57 }]);
  });
});

const sorted = (defs: string[]): string[] => [...defs].sort((a, b) => a.localeCompare(b));

describe("level-01 wave data over a multi-tick loop", () => {
  const world = simulate({ until: third.tick + 2000, waves: level01 });

  it("sends each wave exactly once", () => {
    expect(world.sent).toHaveLength(level01.length);
  });

  it("sends each wave with its full composition at its tick", () => {
    expect(world.sent.slice(0, 2).map((s) => s.tick)).toEqual([first.tick, second.tick]);
    expect(sorted(world.sent[0].defs)).toEqual(sorted(first.units));
    expect(sorted(world.sent[1].defs)).toEqual(sorted(second.units));
  });

  it("sends the third wave at the end of the grace since the fixture cannot build all of it", () => {
    expect(world.sent[2].tick).toBe(third.tick + config.graceTicks);
  });

  it("never sends units stocked for the next wave during the earlier wave", () => {
    const firstSend = world.sent[0];
    expect(firstSend.defs).toHaveLength(first.units.length);
    expect(world.sent.filter((s) => s.tick > first.tick && s.tick < second.tick)).toEqual([]);
  });
});
