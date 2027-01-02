import { describe, expect, it } from "vitest";
import { planEnemyCommands } from "../../src/ai/enemy";
import {
  EMPTY_AI_MEMORY,
  type AiCommand,
  type EnemyConfig,
  type OwnedUnit,
} from "../../src/ai/types";
import { built, config as base, snapshot, unit } from "./support/aiFixtures";

const config: EnemyConfig = { ...base, response: { retreatLossPercent: 50, defenceRadius: 8 } };
const economy = built("power", "refinery", "barracks", "factory");
const near: OwnedUnit = { ...unit(60, "infantry"), x: 85, y: 16 };
const far: OwnedUnit = { ...unit(61, "infantry"), x: 40, y: 40 };
const worker: OwnedUnit = { ...unit(62, "harvester"), x: 84, y: 15 };

function moves(commands: AiCommand[]): AiCommand[] {
  return commands.filter((c) => c.type === "attackMove");
}

function thinkAfterHit(cfg = config, units = [near, far, worker], hp = 90) {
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

  it("keeps the health readings for the next think", () => {
    expect(thinkAfterHit().memory.structureHealth).toEqual({ 7: 90 });
  });
});
