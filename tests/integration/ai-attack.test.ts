import { describe, expect, it } from "vitest";
import { playIdlePlayer } from "./support/idlePlayerRun";

const PROBE_TICK = 3000;
const FIRST_WAVE_TICK = 6000;
const FIRST_DAMAGE_BUDGET = 4500;
const DEFEAT_BUDGET = 16_000;

describe.each([
  ["meridian", "tessarine"],
  ["tessarine", "meridian"],
])("level-01 idle %s player against a %s enemy", (...houses) => {
  const run = playIdlePlayer(houses, DEFEAT_BUDGET);

  it("issues no player command", () => {
    expect(run.humanCommands).toBe(0);
  });

  it("is first damaged by an enemy unit after the restraint probe tick, within budget", () => {
    expect(run.firstDamageTick).toBeGreaterThan(PROBE_TICK);
    expect(run.firstDamageTick).toBeLessThan(FIRST_DAMAGE_BUDGET);
  });

  it("is damaged on the tick an enemy unit first fires", () => {
    expect(run.firstDamageTick).toBe(run.firstEnemyShotTick);
  });

  it("sends a group of more than probe size to attack, not before the authored first-wave tick", () => {
    expect(run.groupAttackTicks[0]).toBeGreaterThanOrEqual(FIRST_WAVE_TICK);
  });

  it("reaches defeat within budget", () => {
    expect(run.defeatTick).toBeDefined();
    expect(run.defeatTick).toBeLessThan(DEFEAT_BUDGET);
  });
});
