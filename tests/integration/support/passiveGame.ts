import { Outcome } from "../../../src/sim/battle";
import type { Sim } from "../../../src/sim/tick";
import { createSimFromInit } from "../../../src/worker/simFactory";

export const PASSIVE_RUN_TICKS = 12_000;
const ENEMY_SEAT = 1;

export interface PassiveRun {
  readonly waveTicks: number[];
  readonly waveSizes: number[];
  readonly peakBank: number;
  readonly finalBank: number;
  readonly defeatTick: number | undefined;
}

function waveLaunches(sim: Sim): { tick: number; size: number }[] {
  return sim.generatedLog.flatMap(({ tick, command }) =>
    command.type === "attackMove" ? [{ tick, size: command.unitIds.length }] : [],
  );
}

export function playPassive(factions: readonly string[], seed: number, ticks: number): PassiveRun {
  const sim = createSimFromInit({ type: "init", level: "level-01", factions: [...factions], seed });
  let peakBank = 0;
  let defeatTick: number | undefined;
  for (let tick = 0; tick < ticks && defeatTick === undefined; tick++) {
    sim.step();
    peakBank = Math.max(peakBank, sim.world.players[ENEMY_SEAT].supplies);
    if (sim.world.battle.outcome === Outcome.Defeat) defeatTick = tick;
  }
  const launches = waveLaunches(sim);
  return {
    waveTicks: launches.map((launch) => launch.tick),
    waveSizes: launches.map((launch) => launch.size),
    peakBank,
    finalBank: sim.world.players[ENEMY_SEAT].supplies,
    defeatTick,
  };
}
