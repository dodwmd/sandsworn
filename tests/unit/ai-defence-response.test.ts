import { describe, expect, it } from "vitest";
import { planEnemyCommands } from "../../src/ai/enemy";
import {
  EMPTY_AI_MEMORY,
  type AiCommand,
  type AiPlan,
  type EnemyConfig,
  type OwnedUnit,
} from "../../src/ai/types";
import { built, config as base, snapshot, unit } from "./support/aiFixtures";

const config: EnemyConfig = { ...base, response: { retreatLossPercent: 50, defenceRadius: 8 } };
const economy = built("power", "refinery", "barracks", "factory");
const near: OwnedUnit = { ...unit(60, "infantry"), x: 87, y: 18 };
const far: OwnedUnit = { ...unit(61, "infantry"), x: 40, y: 40 };
const worker: OwnedUnit = { ...unit(62, "harvester"), x: 84, y: 15 };

function moves(commands: AiCommand[]): AiCommand[] {
  return commands.filter((c) => c.type === "attackMove");
}

function thinkAfterHit(cfg = config, units = [near, far, worker], hp = 90): AiPlan {
  const calm = snapshot({ structures: economy, units, structureHealth: { 7: 100 } });
  const first = planEnemyCommands(calm, cfg, 100, EMPTY_AI_MEMORY);
  const hit = snapshot({ structures: economy, units, structureHealth: { 7: hp } });
  return planEnemyCommands(hit, cfg, 120, first.memory);
}

describe("base defence response", () => {
  it("sends idle fighters within the radius to a structure that lost health", () => {
    expect(moves(thinkAfterHit().commands)).toEqual([
      { type: "attackMove", unitIds: [60], x: 83, y: 14 },
    ]);
  });

  it("does nothing when health did not drop", () => {
    expect(moves(thinkAfterHit(config, [near], 100).commands)).toEqual([]);
  });

  it("does nothing on the first think, with no earlier health to compare", () => {
    const hit = snapshot({ structures: economy, units: [near], structureHealth: { 7: 10 } });
    expect(moves(planEnemyCommands(hit, config, 100, EMPTY_AI_MEMORY).commands)).toEqual([]);
  });

  it("does nothing without a response block", () => {
    expect(moves(thinkAfterHit(base, [near], 1).commands)).toEqual([]);
  });

  it("skips units that are busy", () => {
    expect(moves(thinkAfterHit(config, [{ ...near, activity: "busy" }]).commands)).toEqual([]);
  });

  it("leaves a live wave to its own retarget orders", () => {
    const calm = snapshot({ structures: economy, units: [near], structureHealth: { 7: 100 } });
    const wave = { units: [{ id: 60, defId: "infantry" }], size: 1, spent: false, patrolStep: 0 };
    const memory = { launchedWaves: 1, wave, structureHealth: { 7: 100 } };
    const hit = { ...calm, structureHealth: { 7: 50 } };
    const run = planEnemyCommands(hit, config, 120, memory);
    expect(moves(run.commands)).toEqual([]);
  });

  it("does not re-order a unit that a launch sent this think", () => {
    const wave = [unit(41, "infantry"), { ...unit(42, "infantry"), x: 87, y: 18 }];
    const calm = snapshot({ structures: economy, units: wave, structureHealth: { 7: 100 } });
    const first = planEnemyCommands(calm, config, 1100, EMPTY_AI_MEMORY);
    const hit = { ...calm, structureHealth: { 7: 50 } };
    const run = planEnemyCommands(hit, config, 1200, first.memory);
    const sent = moves(run.commands).flatMap((c) => (c.type === "attackMove" ? c.unitIds : []));
    expect(sent.filter((id) => id === 42)).toHaveLength(1);
  });

  it("does not re-order a unit that a surplus launch sent this think", () => {
    const spare = { bankThreshold: 0, maxSpareUnits: 1, units: ["infantry"] };
    const cfg = { ...config, waves: [], surplus: spare };
    const run = thinkAfterHit(cfg, [near]);
    const orders = moves(run.commands);
    expect(orders).toEqual([{ type: "attackMove", unitIds: [60], x: 11, y: 57 }]);
  });

  it("leaves a unit that is firing to its own target", () => {
    expect(moves(thinkAfterHit(config, [{ ...near, firing: true }]).commands)).toEqual([]);
  });

  it("does not count a structure placed since the last think as attacked", () => {
    const calm = snapshot({ structures: economy, units: [near], structureHealth: {} });
    const first = planEnemyCommands(calm, config, 100, EMPTY_AI_MEMORY);
    const later = snapshot({ structures: economy, units: [near], structureHealth: { 7: 100 } });
    expect(moves(planEnemyCommands(later, config, 120, first.memory).commands)).toEqual([]);
  });

  it("answers at exactly the radius and not one tile past it", () => {
    const edge = { ...unit(63, "infantry"), x: 83 + 8, y: 14 };
    const past = { ...unit(64, "infantry"), x: 83 + 9, y: 14 };
    const sent = moves(thinkAfterHit(config, [edge, past]).commands);
    expect(sent).toEqual([{ type: "attackMove", unitIds: [63], x: 83, y: 14 }]);
  });

  it("lets the units of a spent wave defend", () => {
    const wave = { units: [{ id: 60, defId: "infantry" }], size: 1, spent: true, patrolStep: 0 };
    const memory = { launchedWaves: 1, wave, structureHealth: { 7: 100 } };
    const hit = snapshot({ structures: economy, units: [near], structureHealth: { 7: 50 } });
    const sent = moves(planEnemyCommands(hit, config, 120, memory).commands);
    expect(sent).toEqual([{ type: "attackMove", unitIds: [60], x: 83, y: 14 }]);
  });

  it("sends only infantry and vehicles, not lifters, worms or unknown units", () => {
    const units = [
      ...config.units,
      { id: "lifter", cost: 1, class: "air" as const },
      { id: "wyrm", cost: 1, class: "worm" as const },
    ];
    const cfg = { ...config, units };
    const others = ["lifter", "wyrm", "ghost"].map((id, i) => ({
      ...unit(70 + i, id),
      x: 87,
      y: 18,
    }));
    const sent = moves(thinkAfterHit(cfg, [near, ...others]).commands);
    expect(sent).toEqual([{ type: "attackMove", unitIds: [60], x: 83, y: 14 }]);
  });

  it("gives a defender already beside the structure no order while the hits keep coming", () => {
    const beside = { ...unit(60, "infantry"), x: 85, y: 14 };
    let memory = EMPTY_AI_MEMORY;
    let orders = 0;
    for (let think = 0; think < 100; think++) {
      const hp = 3000 - 10 * think;
      const snap = snapshot({ structures: economy, units: [beside], structureHealth: { 7: hp } });
      const run = planEnemyCommands(snap, config, 100, memory);
      orders += moves(run.commands).length;
      memory = run.memory;
    }
    expect(orders).toBe(0);
  });

  it.each([
    ["east", 86, 14, false],
    ["west", 80, 14, false],
    ["north", 83, 11, false],
    ["south", 83, 17, false],
    ["east", 87, 14, true],
    ["north", 83, 10, true],
    ["south", 83, 18, true],
  ])("a fighter at %s %i,%i: sent is %s", (_side, x, y, sent) => {
    const fighter = { ...unit(63, "infantry"), x, y };
    const orders = moves(thinkAfterHit(config, [fighter]).commands);
    expect(orders).toHaveLength(sent ? 1 : 0);
  });

  it("sends a vehicle", () => {
    const buggy = { ...unit(64, "scout-buggy"), x: 88, y: 18 };
    expect(moves(thinkAfterHit(config, [buggy]).commands)).toEqual([
      { type: "attackMove", unitIds: [64], x: 83, y: 14 },
    ]);
  });

  it("keeps the health readings for the next think", () => {
    expect(thinkAfterHit().memory.structureHealth).toEqual({ 7: 90 });
  });
});
