import { describe, expect, it } from "vitest";
import factions from "../../src/data/factions.json";
import {
  playRestraint,
  sendEveryFighter,
  sendOneScout,
  type PlayerScript,
  type RestraintRun,
} from "./support/restraintGame";

const THINK_INTERVAL = 20;
const RUN_TICKS = 13_000;
const FALLBACK_TICK = 12_000;
const AUTHORED_FIRST_WAVE_TICK = 6000;
const ARMY_SENT_TICK = 9600;
const SCOUT_SENT_TICK = 4500;
const AUTHORED_FIRST_WAVE_SIZE = 4;
const POST_CONTACT_BANK_BOUND = 12_000;
const FIRST_WAVES_COMPARED = 2;
const BANK_BOUND_WHILE_WAITING = 20_000;

const PER_MILLE = 1000;

/** The bounds were set at raw speed; the AI house earns in proportion to its unitSpeed, so they scale with it. */
function boundFor(enemyHouse: string, bound: number): number {
  const enemy = factions.find((faction) => faction.id === enemyHouse);
  return Math.floor((bound * (enemy?.modifiers.unitSpeed ?? PER_MILLE)) / PER_MILLE);
}

const RUSH: PlayerScript[] = [{ tick: 1000, act: sendEveryFighter }];
const SCOUT: PlayerScript[] = [{ tick: SCOUT_SENT_TICK, act: sendOneScout }];
const ARMY: PlayerScript[] = [{ tick: ARMY_SENT_TICK, act: sendEveryFighter }];

const HOUSES = [
  ["meridian", "tessarine"],
  ["tessarine", "meridian"],
] as const;

function play(
  factions: readonly string[],
  scripts: PlayerScript[],
  restraint = true,
): RestraintRun {
  return playRestraint(factions, 1, { ticks: RUN_TICKS, scripts, wyrms: false, restraint });
}

describe.each(HOUSES)("level-01 enemy against an aggressive %s player (%s enemy)", (...houses) => {
  const run = play(houses, RUSH);
  const unrestrained = play(houses, RUSH, false);

  it("is touched long before the probe would have left", () => {
    expect(run.contactTick).toBeGreaterThan(1000);
    expect(run.contactTick).toBeLessThan(3000);
  });

  it("sends no probe once contact came first", () => {
    expect(run.probeTick).toBeUndefined();
  });

  it("launches the first waves of the same level without a restraint block, tick for tick", () => {
    const compared = Math.min(unrestrained.waveTicks.length, FIRST_WAVES_COMPARED);
    expect(compared).toBeGreaterThanOrEqual(FIRST_WAVES_COMPARED);
    expect(run.waveTicks.slice(0, compared)).toEqual(unrestrained.waveTicks.slice(0, compared));
    expect(run.waveSizes.slice(0, compared)).toEqual(unrestrained.waveSizes.slice(0, compared));
  });

  it("keeps the unspent bank under the raw-speed bound scaled by the enemy house speed", () => {
    expect(run.peakBank).toBeLessThan(boundFor(houses[1], POST_CONTACT_BANK_BOUND));
  });
});

describe.each(HOUSES)("level-01 enemy against a scouting %s player (%s enemy)", (...houses) => {
  const run = play(houses, SCOUT);

  it("is probed, then touched by the scout once it starts damaging AI units", () => {
    expect(run.probeTick).toBeLessThan(3100);
    expect(run.contactTick).toBeGreaterThan(SCOUT_SENT_TICK);
    expect(run.contactTick).toBeLessThan(AUTHORED_FIRST_WAVE_TICK);
  });

  it("sends its first wave at the authored tick, as contact came before it", () => {
    expect(run.firstWaveTick).toBeGreaterThanOrEqual(AUTHORED_FIRST_WAVE_TICK);
    expect(run.firstWaveTick).toBeLessThanOrEqual(AUTHORED_FIRST_WAVE_TICK + THINK_INTERVAL);
    expect(run.waveSizes[0]).toBe(AUTHORED_FIRST_WAVE_SIZE);
  });
});

describe.each(HOUSES)(
  "level-01 enemy against an army sent at tick 9600, %s player (%s enemy)",
  (...houses) => {
    const run = play(houses, ARMY);

    it("stays gated while nobody has been hurt, then opens when the army deals damage in the field", () => {
      expect(run.contactTick).toBeGreaterThan(ARMY_SENT_TICK);
      expect(run.contactTick).toBeLessThan(FALLBACK_TICK);
    });

    it("launches its first wave within two thinks of that contact", () => {
      const first = run.firstWaveTick ?? Infinity;
      expect(first - (run.contactTick ?? 0)).toBeLessThanOrEqual(THINK_INTERVAL * 2);
      expect(run.waveSizes[0]).toBe(AUTHORED_FIRST_WAVE_SIZE);
    });

    it("keeps the unspent bank under the waiting bound scaled by the enemy house speed", () => {
      expect(run.peakBank).toBeLessThan(boundFor(houses[1], BANK_BOUND_WHILE_WAITING));
    });
  },
);
