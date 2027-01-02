import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AiMemory, AiPlan } from "../../src/ai/types";
import type * as EnemyModule from "../../src/ai/enemy";
import { EMPTY_AI_MEMORY } from "../../src/ai/types";
import { Outcome } from "../../src/sim/battle";
import { AI_THINK_INTERVAL_TICKS } from "../../src/sim/enemy/enemyAi";
import { installGameSystems } from "../../src/sim/gameSystems";
import { Sim } from "../../src/sim/tick";
import { EntityKind } from "../../src/sim/defs";
import { fromInt } from "../../src/sim/fixed";
import { createWorld, spawnEntity, type World } from "../../src/sim/world";
import { requireLevel } from "./support/shippedData";
import {
  aiLevel,
  aiSim,
  data,
  defs,
  ENEMY_SEAT,
  stepTo,
  withBuildSpeed,
} from "./support/enemyAiFixture";

interface Planned {
  tick: number;
  memory: AiMemory;
  plan: AiPlan;
}

const planned = vi.hoisted((): Planned[] => []);

vi.mock("../../src/ai/enemy", async (importOriginal) => {
  const actual = await importOriginal<typeof EnemyModule>();
  return {
    ...actual,
    planEnemyCommands: (...args: Parameters<typeof actual.planEnemyCommands>): AiPlan => {
      const plan = actual.planEnemyCommands(...args);
      planned.push({ tick: args[2], memory: args[3], plan });
      return plan;
    },
  };
});

beforeEach(() => {
  planned.length = 0;
});

describe("enemy AI cadence", () => {
  it("thinks once per interval, starting on the first tick", () => {
    const sim = aiSim();
    stepTo(sim, 2 * AI_THINK_INTERVAL_TICKS + 5);
    expect(planned.map((entry) => entry.tick)).toEqual([0, 20, 40]);
  });

  it("starts from an empty memory and carries each plan's memory into the next think", () => {
    const sim = aiSim();
    stepTo(sim, 2 * AI_THINK_INTERVAL_TICKS + 1);
    expect(planned[0].memory).toBe(EMPTY_AI_MEMORY);
    expect(planned[1].memory).toBe(planned[0].plan.memory);
    expect(planned[2].memory).toBe(planned[1].plan.memory);
  });

  it("keeps the memory a plan returns, even when it changed", () => {
    const level = { ...aiLevel, enemy: { ...aiLevel.enemy, waves: [{ tick: 0, units: [] }] } };
    stepTo(aiSim(data, level), AI_THINK_INTERVAL_TICKS + 1);
    expect(planned[0].plan.memory).toEqual({ launchedWaves: 1, structureHealth: { 1: 3000 } });
    expect(planned[1].memory).toBe(planned[0].plan.memory);
  });

  it.each([
    ["a victory", Outcome.Victory],
    ["a defeat", Outcome.Defeat],
  ])("stops thinking once the battle ends in %s", (_name, outcome) => {
    const sim = aiSim();
    stepTo(sim, AI_THINK_INTERVAL_TICKS + 1);
    const before = planned.length;
    sim.world.battle.outcome = outcome;
    stepTo(sim, 4 * AI_THINK_INTERVAL_TICKS + 1);
    expect(planned).toHaveLength(before);
  });

  it("does not think for a world without an AI seat", () => {
    const players = [
      { id: 0, factionId: "meridian", supplies: 0, powerProduced: 0, powerUsed: 0, isAI: false },
    ];
    const sim = new Sim(createWorld({ width: 8, height: 8, seed: 1, players }));
    installGameSystems(sim, data, requireLevel(data, "level-01"));
    stepTo(sim, 45);
    expect(planned).toEqual([]);
  });
});

describe("enemy AI commands", () => {
  it("submits through the command queue as the AI seat", () => {
    const sim = aiSim();
    const submit = vi.spyOn(sim, "submitGenerated");
    sim.step();
    expect(submit).toHaveBeenCalledTimes(1);
    expect(submit).toHaveBeenCalledWith(
      { type: "queueStructure", player: ENEMY_SEAT, structureId: "power" },
      ENEMY_SEAT,
    );
  });

  it("applies the command at the start of the next tick, after validation", () => {
    const sim = aiSim();
    sim.step();
    expect(sim.generatedLog).toEqual([]);
    sim.step();
    expect(sim.generatedLog).toEqual([
      {
        tick: 1,
        player: ENEMY_SEAT,
        command: { type: "queueStructure", player: ENEMY_SEAT, structureId: "power" },
      },
    ]);
  });

  it("charges the AI seat like any player, and never the human seat", () => {
    const sim = aiSim();
    stepTo(sim, 3);
    expect(sim.world.players[0].supplies).toBe(aiLevel.startingSupplies);
    expect(sim.world.players[ENEMY_SEAT].supplies).toBeLessThan(aiLevel.startingSupplies);
  });
});

describe("enemy AI installation", () => {
  it("adds one system for the AI seat on top of the fourteen game systems", () => {
    expect(aiSim().systems).toHaveLength(15);
  });
});

describe("enemy AI position in the tick", () => {
  it("sees a structure that production finished this very tick", () => {
    const sim = aiSim(withBuildSpeed(data, "tessarine", 1000));
    stepTo(sim, 203);
    const power = sim.generatedLog.find((entry) => entry.command.type === "placeStructure");
    expect(power?.tick).toBe(201);
  });
});

function harvesterAt(world: World, x: number, y: number): number {
  return spawnEntity(world, {
    def: defs.unit("harvester")?.index ?? -1,
    kind: EntityKind.unit,
    owner: ENEMY_SEAT,
    x: fromInt(x),
    y: fromInt(y),
    hp: 10,
  });
}

function harvestOrders(sim: Sim): Sim["generatedLog"] {
  return sim.generatedLog.filter((entry) => entry.command.type === "harvest");
}

describe("enemy AI seats", () => {
  it("drives a seat because it is flagged AI, not because of its number", () => {
    const sim = aiSim(data, aiLevel, (world) => {
      world.players[ENEMY_SEAT].isAI = false;
    });
    stepTo(sim, 45);
    expect(planned).toEqual([]);
    expect(sim.generatedLog).toEqual([]);
  });

  it("drives every AI seat, each with its own house", () => {
    const roomy = {
      ...aiLevel,
      startingSlabs: [{ x: 0, y: 2, w: 9, h: 10 }, aiLevel.startingSlabs[1]],
    };
    const sim = aiSim(data, roomy, (world) => {
      world.players[0].isAI = true;
    });
    stepTo(sim, 2);
    expect(sim.generatedLog.map((entry) => [entry.tick, entry.player, entry.command.type])).toEqual(
      [
        [1, 0, "queueStructure"],
        [1, 1, "queueStructure"],
      ],
    );
    expect(planned.map((entry) => entry.tick)).toEqual([0, 0]);
  });
});

describe("enemy AI sees only what the seat has seen", () => {
  const seenField = { x: 16, y: 11, radius: 1, amount: 100 };
  const farField = { x: 22, y: 2, radius: 1, amount: 100 };

  function withHarvester(field: typeof seenField): Sim {
    const level = { ...aiLevel, glintFields: [field] };
    return aiSim(data, level, (world) => {
      harvesterAt(world, 12, 10);
    });
  }

  it("sends an idle harvester to a glint field in sight", () => {
    const sim = withHarvester(seenField);
    stepTo(sim, 2);
    expect(harvestOrders(sim)).toEqual([
      { tick: 1, player: ENEMY_SEAT, command: { type: "harvest", unitIds: [2], x: 16, y: 11 } },
    ]);
  });

  it("does not send it to a glint field in the fog", () => {
    const sim = withHarvester(farField);
    stepTo(sim, 2);
    expect(harvestOrders(sim)).toEqual([]);
  });
});
