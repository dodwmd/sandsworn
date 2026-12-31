import { rawGameContent } from "../../../src/data/content";
import { loadGameData } from "../../../src/data/loader";
import { Outcome } from "../../../src/sim/battle";
import { createDefLookup, EntityKind } from "../../../src/sim/defs";
import { toInt } from "../../../src/sim/fixed";
import type { Sim } from "../../../src/sim/tick";
import { createSimFromInit, createSimFromLevel } from "../../../src/worker/simFactory";
import { withoutWyrms } from "../../unit/support/shippedData";

const PLAYER_SEAT = 0;
const ENEMY_SEAT = 1;
const PROBE_MAX_SIZE = 2;
const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);

export const MOST_PROBES = 3;
const STALL_RETRY_WINDOW = 40;

export function retriesOnlyRightAfterALaunch(ticks: readonly number[]): boolean {
  return ticks.every((tick, i) => i === 0 || tick - ticks[i - 1] <= STALL_RETRY_WINDOW);
}

export interface PlayerScript {
  readonly tick: number;
  readonly act: (sim: Sim) => void;
}

export interface RestraintRun {
  /** Closest any probe unit came to the player's start, Chebyshev tiles; Infinity if none moved. */
  readonly probeClosest: number;
  /** Ticks at which a probe-sized attack-move left, before the first wave. */
  readonly probeLaunchTicks: readonly number[];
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
  extra: { peak: number; defeat?: number; probeClosest: number },
): RestraintRun {
  const launches = enemyLaunches(sim);
  const probes = launches.findIndex((launch) => launch.size > PROBE_MAX_SIZE);
  const probeCount = probes < 0 ? launches.length : probes;
  const waves = launches.slice(probeCount);
  return {
    sim,
    probeTick: launches.at(0) !== undefined && probeCount > 0 ? launches[0].tick : undefined,
    contactTick,
    firstWaveTick: waves.at(0)?.tick,
    waveTicks: waves.map((launch) => launch.tick),
    waveSizes: waves.map((launch) => launch.size),
    probeClosest: extra.probeClosest,
    probeLaunchTicks: launches.slice(0, probeCount).map((launch) => launch.tick),
    peakBank: extra.peak,
    defeatTick: extra.defeat,
  };
}

class ProbeTracker {
  private readonly ids = new Set<number>();
  private scanned = 0;
  closest = Infinity;

  constructor(private readonly target: { x: number; y: number }) {}

  observe(sim: Sim): void {
    const log = sim.generatedLog;
    for (; this.scanned < log.length; this.scanned++) {
      const { command } = log[this.scanned];
      const small = command.type === "attackMove" && command.unitIds.length <= PROBE_MAX_SIZE;
      if (small) command.unitIds.forEach((id) => this.ids.add(id));
    }
    const { store } = sim.world;
    for (const id of this.ids) {
      if (!store.isAlive(id) || store.owner[id] !== ENEMY_SEAT) continue;
      const dx = Math.abs(toInt(store.x[id]) - this.target.x);
      const dy = Math.abs(toInt(store.y[id]) - this.target.y);
      this.closest = Math.min(this.closest, Math.max(dx, dy));
    }
  }
}

export interface RestraintOptions {
  readonly ticks: number;
  readonly scripts?: readonly PlayerScript[];
  readonly wyrms?: boolean;
}

function playerStart(): { x: number; y: number } {
  const level = data.levels.get("level-01");
  if (!level) throw new Error("level-01 missing from shipped data");
  return level.playerStart;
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
  const tracker = new ProbeTracker(playerStart());
  let peakBank = 0;
  let contactTick: number | undefined;
  let defeatTick: number | undefined;
  for (let tick = 0; tick < ticks && defeatTick === undefined; tick++) {
    for (const script of scripts) if (script.tick === tick) script.act(sim);
    sim.step();
    tracker.observe(sim);
    peakBank = Math.max(peakBank, sim.world.players[ENEMY_SEAT].supplies);
    if (contactTick === undefined && sim.world.battle.engaged[ENEMY_SEAT] === 1) contactTick = tick;
    if (sim.world.battle.outcome === Outcome.Defeat) defeatTick = tick;
  }
  const extra = { peak: peakBank, defeat: defeatTick, probeClosest: tracker.closest };
  return summarise(sim, contactTick, extra);
}
