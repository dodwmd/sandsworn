import { describe, expect, it } from "vitest";
import { Order } from "../../../src/sim/orderState";
import type { Sim } from "../../../src/sim/tick";
import { playRestraint, type RestraintRun } from "./restraintGame";

export const MERIDIAN_PLAYER = ["meridian", "tessarine"];
export const TESSARINE_PLAYER = ["tessarine", "meridian"];

const SEEDS = [1, 2, 3, 4, 5, 6];
const PROBE_TICK = 3001;
const CONTACT_TICK = 4800;
const ENEMY_SEAT = 1;
const FIRST_WAVE_TICK = 6001;
const TICKS_AFTER_LAUNCH = 30;

interface ExitReport {
  readonly probeLaunchTicks: readonly number[];
  readonly waveUnits: readonly number[];
  readonly stillIdle: readonly number[];
}

function firstWaveUnits(run: RestraintRun): number[] {
  const launch = run.sim.generatedLog.find(
    ({ tick, command }) => tick === run.firstWaveTick && command.type === "attackMove",
  );
  return launch?.command.type === "attackMove" ? launch.command.unitIds : [];
}

function openTheGate(sim: Sim): void {
  sim.world.battle.engaged[ENEMY_SEAT] = 1;
}

function playFirstWaveExit(houses: readonly string[], seed: number, wyrms: boolean): ExitReport {
  const run = playRestraint(houses, seed, {
    ticks: FIRST_WAVE_TICK + TICKS_AFTER_LAUNCH,
    wyrms,
    scripts: [{ tick: CONTACT_TICK, act: openTheGate }],
  });
  const { store } = run.sim.world;
  const waveUnits = firstWaveUnits(run);
  const stillIdle = waveUnits.filter((id) => store.isAlive(id) && store.order[id] === Order.Idle);
  return { probeLaunchTicks: run.probeLaunchTicks, waveUnits, stillIdle };
}

export function describeFirstWaveExit(houses: readonly string[], wyrms: boolean): void {
  const label = `${houses.join(" vs ")}, wyrms ${wyrms ? "on" : "off"}`;
  describe.each(SEEDS)(`${label}, seed %i`, (seed) => {
    const report = playFirstWaveExit(houses, seed, wyrms);

    it("sends the probe once at tick 3001", () => {
      expect(report.probeLaunchTicks).toEqual([PROBE_TICK]);
    });

    it("has every first-wave unit moving shortly after launch", () => {
      expect(report.waveUnits.length).toBeGreaterThan(0);
      expect(report.stillIdle).toEqual([]);
    });
  });
}
