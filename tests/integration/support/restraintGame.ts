import { rawGameContent } from "../../../src/data/content";
import { loadGameData } from "../../../src/data/loader";
import { Outcome } from "../../../src/sim/battle";
import { createDefLookup, EntityKind } from "../../../src/sim/defs";
import type { Sim } from "../../../src/sim/tick";
import { createSimFromInit, createSimFromLevel } from "../../../src/worker/simFactory";
import { withoutWyrms } from "../../unit/support/shippedData";

const PLAYER_SEAT = 0;
const ENEMY_SEAT = 1;
const PROBE_MAX_SIZE = 2;
const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);

export interface PlayerScript {
  readonly tick: number;
  readonly act: (sim: Sim) => void;
}

export interface RestraintRun {
  readonly sim: Sim;
  readonly probeTick: number | undefined;
  readonly contactTick: number | undefined;
  readonly firstWaveTick: number | undefined;
  readonly waveTicks: number[];
  readonly waveSizes: number[];
  readonly peakBank: number;
  readonly defeatTick: number | undefined;
}

function playerFighters(sim: Sim): number[] {
  const { store } = sim.world;
  return [...store.alive()].filter((id) => {
    const def = defs.unitAt(store.def[id]);
    return (
      store.kind[id] === EntityKind.unit &&
      store.owner[id] === PLAYER_SEAT &&
      def !== undefined &&
      def.class !== "harvester"
    );
  });
}

function attackEnemyBase(sim: Sim, unitIds: number[]): void {
  sim.submit({ type: "attackMove", unitIds, x: 82, y: 14 }, PLAYER_SEAT);
}

export function sendEveryFighter(sim: Sim): void {
  attackEnemyBase(sim, playerFighters(sim));
}

export function sendOneScout(sim: Sim): void {
  attackEnemyBase(sim, playerFighters(sim).slice(0, 1));
}

function enemyLaunches(sim: Sim): { tick: number; size: number }[] {
  return sim.generatedLog.flatMap(({ tick, command }) =>
    command.type === "attackMove" ? [{ tick, size: command.unitIds.length }] : [],
  );
}

function summarise(
  sim: Sim,
  contactTick: number | undefined,
  peak: number,
  defeat?: number,
): RestraintRun {
  const launches = enemyLaunches(sim);
  const first = launches.at(0);
  const hasProbe = first !== undefined && first.size <= PROBE_MAX_SIZE;
  const waves = hasProbe ? launches.slice(1) : launches;
  return {
    sim,
    probeTick: hasProbe ? first.tick : undefined,
    contactTick,
    firstWaveTick: waves.at(0)?.tick,
    waveTicks: waves.map((launch) => launch.tick),
    waveSizes: waves.map((launch) => launch.size),
    peakBank: peak,
    defeatTick: defeat,
  };
}

export interface RestraintOptions {
  readonly ticks: number;
  readonly scripts?: readonly PlayerScript[];
  readonly wyrms?: boolean;
}

function createSim(factions: readonly string[], seed: number, wyrms: boolean): Sim {
  const init = { type: "init", level: "level-01", factions: [...factions], seed } as const;
  if (wyrms) return createSimFromInit(init);
  const level = data.levels.get(init.level);
  if (!level) throw new Error("level-01 missing from shipped data");
  return createSimFromLevel(init, withoutWyrms(level));
}

export function playRestraint(
  factions: readonly string[],
  seed: number,
  options: RestraintOptions,
): RestraintRun {
  const { ticks, scripts = [], wyrms = true } = options;
  const sim = createSim(factions, seed, wyrms);
  let peakBank = 0;
  let contactTick: number | undefined;
  let defeatTick: number | undefined;
  for (let tick = 0; tick < ticks && defeatTick === undefined; tick++) {
    for (const script of scripts) if (script.tick === tick) script.act(sim);
    sim.step();
    peakBank = Math.max(peakBank, sim.world.players[ENEMY_SEAT].supplies);
    if (contactTick === undefined && sim.world.battle.engaged[ENEMY_SEAT] === 1) contactTick = tick;
    if (sim.world.battle.outcome === Outcome.Defeat) defeatTick = tick;
  }
  return summarise(sim, contactTick, peakBank, defeatTick);
}
