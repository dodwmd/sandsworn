import { describe, expect, it } from "vitest";
import {
  playRestraint,
  sendEveryFighter,
  sendOneScout,
  type PlayerScript,
  type RestraintRun,
} from "./restraintGame";

const THINK_INTERVAL = 20;
const RUN_TICKS = 13_000;
const FALLBACK_TICK = 12_000;
const AUTHORED_FIRST_WAVE_TICK = 6000;
const ARMY_SENT_TICK = 9600;
const AUTHORED_FIRST_WAVE_SIZE = 4;
const POST_CONTACT_BANK_BOUND = 12_000;
const BANK_BOUND_WHILE_WAITING = 20_000;

const RUSH: PlayerScript[] = [{ tick: 1500, act: sendEveryFighter }];
const SCOUT: PlayerScript[] = [{ tick: 4800, act: sendOneScout }];
const ARMY: PlayerScript[] = [{ tick: ARMY_SENT_TICK, act: sendEveryFighter }];

/** Wave launches of main (before the restraint block existed) against the same rush, keyed by the player house, no wyrms. Only the waves that main launched with both houses' first two groups are pinned; later groups depend on spares and are not. */
const MAIN_RUSH = {
  meridian: { ticks: [6001, 6421, 7061], sizes: [4, 10, 10] },
  tessarine: { ticks: [6001, 6541], sizes: [4, 10] },
};
type House = keyof typeof MAIN_RUSH;

function play(factions: readonly string[], scripts: PlayerScript[]): RestraintRun {
  return playRestraint(factions, 1, { ticks: RUN_TICKS, scripts, wyrms: false });
}

function describeRush(houses: readonly [House, string]): void {
  describe(`level-01 enemy against an aggressive ${houses[0]} player (${houses[1]} enemy)`, () => {
    const run = play(houses, RUSH);
    const main = MAIN_RUSH[houses[0]];

    it("is touched long before the probe would have left", () => {
      expect(run.contactTick).toBeGreaterThan(1500);
      expect(run.contactTick).toBeLessThan(3000);
    });

    it("sends no probe once contact came first", () => {
      expect(run.probeTick).toBeUndefined();
    });

    it("launches the same waves as main at the same ticks", () => {
      expect(run.waveTicks.slice(0, main.ticks.length)).toEqual(main.ticks);
      expect(run.waveSizes.slice(0, main.sizes.length)).toEqual(main.sizes);
    });

    it("keeps the unspent bank under the old bound", () => {
      expect(run.peakBank).toBeLessThan(POST_CONTACT_BANK_BOUND);
    });
  });
}

function describeScout(houses: readonly [House, string]): void {
  describe(`level-01 enemy against a scouting ${houses[0]} player (${houses[1]} enemy)`, () => {
    const run = play(houses, SCOUT);

    it("is probed, then touched by the scout once it starts damaging AI units", () => {
      expect(run.probeTick).toBeLessThan(3100);
      expect(run.contactTick).toBeGreaterThan(4800);
      expect(run.contactTick).toBeLessThan(AUTHORED_FIRST_WAVE_TICK);
    });

    it("sends its first wave at the authored tick, as contact came before it", () => {
      expect(run.firstWaveTick).toBeGreaterThanOrEqual(AUTHORED_FIRST_WAVE_TICK);
      expect(run.firstWaveTick).toBeLessThanOrEqual(AUTHORED_FIRST_WAVE_TICK + THINK_INTERVAL);
      expect(run.waveSizes[0]).toBe(AUTHORED_FIRST_WAVE_SIZE);
    });
  });
}

function describeArmy(houses: readonly [House, string]): void {
  describe(`level-01 enemy against an army sent at tick 9600, ${houses[0]} player (${houses[1]} enemy)`, () => {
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

    it("keeps the unspent bank under the bound for waiting", () => {
      expect(run.peakBank).toBeLessThan(BANK_BOUND_WHILE_WAITING);
    });
  });
}

export function describeRestraint(houses: readonly [House, string]): void {
  describeRush(houses);
  describeScout(houses);
  describeArmy(houses);
}
