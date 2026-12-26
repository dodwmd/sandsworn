import { describe, expect, it } from "vitest";
import { planEnemyCommands } from "../../src/ai/enemy";
import { EMPTY_AI_MEMORY, type AiCommand, type AiMemory, type OwnedUnit } from "../../src/ai/types";
import { LevelDefSchema } from "../../src/data/schema";
import levelData from "../../src/data/levels/level-01.json";
import { built, config, pending, plan, snapshot, unit } from "./support/aiFixtures";

const level01 = LevelDefSchema.parse(levelData).enemy.waves;
const level01Config = { ...config, waves: level01 };
const harvester = unit(46, "harvester", "harvesting");
const economy = built("power", "refinery", "barracks", "factory");
const [first, second, third] = level01;

describe("wave memory", () => {
  it("records a launched wave and does not launch it again", () => {
    const snap = snapshot({ structures: economy, units: [harvester, unit(41, "infantry")] });
    const run = planEnemyCommands(snap, config, 600, EMPTY_AI_MEMORY);
    expect(run.memory).toEqual({ launchedWaves: 1 });
    expect(plan(snap, config, 601, run.memory).filter((c) => c.type === "attackMove")).toEqual([]);
  });

  it("keeps the memory unchanged when nothing launched", () => {
    const snap = snapshot({ structures: economy });
    expect(planEnemyCommands(snap, config, 600, EMPTY_AI_MEMORY).memory).toBe(EMPTY_AI_MEMORY);
  });

  it("does not mutate the memory and keeps it JSON-safe", () => {
    const snap = snapshot({ structures: economy, units: [harvester, unit(41, "infantry")] });
    const memory: AiMemory = { launchedWaves: 0 };
    const next = planEnemyCommands(snap, config, 600, memory).memory;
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
    const run = planEnemyCommands(snap, config, 600, EMPTY_AI_MEMORY);
    const later = snapshot({
      structures: economy,
      units: [unit(42, "infantry"), unit(43, "scout-buggy")],
    });
    expect(plan(later, config, 700, run.memory).filter((c) => c.type === "attackMove")).toEqual([]);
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

interface World {
  idle: Map<string, number>;
  sent: { tick: number; defs: string[] }[];
  queued: string[];
}

function worldUnits(world: World): OwnedUnit[] {
  let id = 100;
  return [...world.idle].flatMap(([defId, count]) =>
    Array.from({ length: count }, () => unit(id++, defId)),
  );
}

function applyToWorld(world: World, tick: number, commands: AiCommand[], units: OwnedUnit[]): void {
  for (const command of commands) {
    if (command.type === "queueUnit") world.queued.push(command.unitId);
    if (command.type !== "attackMove") continue;
    const defs = command.unitIds.map((id) => units.find((u) => u.id === id)?.defId ?? "?");
    for (const defId of defs) world.idle.set(defId, (world.idle.get(defId) ?? 0) - 1);
    world.sent.push({ tick, defs });
  }
}

function arrive(world: World): void {
  for (const defId of world.queued.splice(0))
    world.idle.set(defId, (world.idle.get(defId) ?? 0) + 1);
}

function simulate(until: number): World {
  const world: World = { idle: new Map(), sent: [], queued: [] };
  let memory = EMPTY_AI_MEMORY;
  for (let tick = 0; tick <= until; tick += 50) {
    arrive(world);
    const units = worldUnits(world);
    const snap = snapshot({
      structures: economy,
      units: [unit(1, "harvester", "harvesting"), ...units],
      pendingUnits: world.queued.map((defId) => pending(defId)),
    });
    const run = planEnemyCommands(snap, level01Config, tick, memory);
    memory = run.memory;
    applyToWorld(world, tick, run.commands, units);
  }
  return world;
}

const sorted = (defs: string[]): string[] => [...defs].sort((a, b) => a.localeCompare(b));

describe("level-01 wave data over a multi-tick loop", () => {
  const world = simulate(third.tick + 2000);

  it("sends each wave exactly once", () => {
    expect(world.sent).toHaveLength(level01.length);
  });

  it("sends each wave with its full composition at its tick", () => {
    expect(world.sent.map((s) => s.tick)).toEqual(level01.map((w) => w.tick));
    expect(sorted(world.sent[0].defs)).toEqual(sorted(first.units));
    expect(sorted(world.sent[1].defs)).toEqual(sorted(second.units));
  });

  it("never sends units stocked for the next wave during the earlier wave", () => {
    const firstSend = world.sent[0];
    expect(firstSend.defs).toHaveLength(first.units.length);
    expect(world.sent.filter((s) => s.tick > first.tick && s.tick < second.tick)).toEqual([]);
  });
});
