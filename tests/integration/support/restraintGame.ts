import { rawGameContent } from "../../../src/data/content";
import { loadGameData } from "../../../src/data/loader";
import { Outcome } from "../../../src/sim/battle";
import { createDefLookup, EntityKind } from "../../../src/sim/defs";
import { toInt } from "../../../src/sim/fixed";
import type { Sim } from "../../../src/sim/tick";
import type { SimEvent } from "../../../src/sim/world";
import { createSimFromInit, createSimFromLevel } from "../../../src/worker/simFactory";
import { withoutRestraint, withoutWyrms } from "../../unit/support/shippedData";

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
  /** First tick the player was damaged by another real seat outside that seat's home. */
  readonly playerDamagedTick: number | undefined;
  readonly firstEnemyShotTick: number | undefined;
  readonly defeatedSeats: readonly number[];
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

interface TrackedRun {
  peak: number;
  defeat?: number;
  contact?: number;
  probeClosest: number;
  playerDamaged?: number;
  firstShot?: number;
  defeatedSeats: number[];
}

function summarise(sim: Sim, contactTick: number | undefined, extra: TrackedRun): RestraintRun {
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
    playerDamagedTick: extra.playerDamaged,
    firstEnemyShotTick: extra.firstShot,
    defeatedSeats: extra.defeatedSeats,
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
  readonly restraint?: boolean;
}

function playerStart(): { x: number; y: number } {
  const level = data.levels.get("level-01");
  if (!level) throw new Error("level-01 missing from shipped data");
  return level.playerStart;
}

function createSim(
  factions: readonly string[],
  seed: number,
  { wyrms = true, restraint = true }: Pick<RestraintOptions, "wyrms" | "restraint">,
): Sim {
  const init = { type: "init", level: "level-01", factions: [...factions], seed } as const;
  if (wyrms && restraint) return createSimFromInit(init);
  const level = data.levels.get(init.level);
  if (!level) throw new Error("level-01 missing from shipped data");
  const withWyrms = wyrms ? level : withoutWyrms(level);
  return createSimFromLevel(init, restraint ? withWyrms : withoutRestraint(withWyrms));
}

function isShotAtPlayer(sim: Sim, event: SimEvent): boolean {
  if (event.type !== "unitFired" || event.owner !== ENEMY_SEAT) return false;
  const { store } = sim.world;
  const [tileX, tileY] = [Math.floor(event.targetX), Math.floor(event.targetY)];
  return [...store.alive()].some(
    (id) =>
      store.owner[id] === PLAYER_SEAT &&
      Math.abs(toInt(store.x[id]) - tileX) <= 1 &&
      Math.abs(toInt(store.y[id]) - tileY) <= 1,
  );
}

function observeTick(sim: Sim, tick: number, events: readonly SimEvent[], run: TrackedRun): void {
  const { battle, players } = sim.world;
  run.peak = Math.max(run.peak, players[ENEMY_SEAT].supplies);
  const shot = events.some((e) => isShotAtPlayer(sim, e));
  if (shot) run.firstShot ??= tick;
  if (battle.engaged[PLAYER_SEAT] === 1) run.playerDamaged ??= tick;
  if (battle.engaged[ENEMY_SEAT] === 1) run.contact ??= tick;
  for (const e of events) if (e.type === "defeat") run.defeatedSeats.push(e.player);
  if (battle.outcome === Outcome.Defeat) run.defeat = tick;
}

export function playRestraint(
  factions: readonly string[],
  seed: number,
  options: RestraintOptions,
): RestraintRun {
  const { ticks, scripts = [] } = options;
  const sim = createSim(factions, seed, options);
  const tracker = new ProbeTracker(playerStart());
  const run: TrackedRun = { peak: 0, probeClosest: Infinity, defeatedSeats: [] };
  for (let tick = 0; tick < ticks && run.defeat === undefined; tick++) {
    for (const script of scripts) if (script.tick === tick) script.act(sim);
    const events = sim.step();
    tracker.observe(sim);
    observeTick(sim, tick, events, run);
  }
  run.probeClosest = tracker.closest;
  return summarise(sim, run.contact, run);
}
