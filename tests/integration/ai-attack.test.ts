import { describe, expect, it } from "vitest";
import levelData from "../../src/data/levels/level-01.json";
import { playRestraint } from "./support/restraintGame";

const { fallbackTick: FALLBACK, probe } = levelData.enemy.restraint;
const [firstWave, secondWave] = levelData.enemy.waves;
const THINK_INTERVAL = 20;
const PLAYER_SEAT = 0;
const FIRST_DAMAGE_BUDGET = probe.tick + 1500;
const DEFEAT_BUDGET = 16_000;

describe.each([
  ["meridian", "tessarine"],
  ["tessarine", "meridian"],
] as const)("level-01 idle %s player against a %s enemy", (...houses) => {
  const enemyHouse = houses[1];
  const run = playRestraint(houses, 1, { ticks: DEFEAT_BUDGET });

  it("is first damaged by an enemy unit after the probe tick, within budget", () => {
    expect(run.playerDamagedTick).toBeGreaterThan(probe.tick);
    expect(run.playerDamagedTick).toBeLessThan(FIRST_DAMAGE_BUDGET);
    expect(run.playerDamagedTick).toBeGreaterThanOrEqual(run.firstEnemyShotTick ?? Infinity);
  });

  it("never damages the enemy outside its home, so the gate opens only at the fallback", () => {
    expect(run.contactTick).toBeUndefined();
    expect(run.waveTicks[0]).toBeGreaterThanOrEqual(FALLBACK);
    expect(run.waveTicks[0]).toBeLessThan(FALLBACK + 5 * THINK_INTERVAL);
    expect(run.waveSizes[0]).toBe(firstWave.units[enemyHouse].length);
  });

  it("follows the first wave with a launch that is not the second authored wave", () => {
    expect(run.waveTicks.length).toBeGreaterThanOrEqual(2);
    expect(run.waveSizes[1]).not.toBe(secondWave.units[enemyHouse].length);
    expect(run.waveTicks[1]).toBeGreaterThan(run.waveTicks[0]);
  });

  it("reaches defeat after the fallback and within budget, with no player command", () => {
    expect(run.sim.log).toEqual([]);
    expect(run.defeatTick).toBeGreaterThanOrEqual(FALLBACK);
    expect(run.defeatTick).toBeLessThan(DEFEAT_BUDGET);
    expect(run.defeatedSeats).toEqual([PLAYER_SEAT]);
  });
});
