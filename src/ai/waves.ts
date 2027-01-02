import { isBuildOrderDone } from "./buildOrder";
import { isGateOpen, waveShift } from "./gate";
import { countById, takeOne } from "./counts";
import { planUnitQueue } from "./production";
import { trackLaunch } from "./waveMemory";
import { DEFAULT_WAVE_GRACE_TICKS } from "./types";
import type {
  AiCommand,
  AiMemory,
  AiSnapshot,
  EnemyConfig,
  OwnedUnit,
  Point,
  WaveConfig,
} from "./types";

function idleUnits(snapshot: AiSnapshot): OwnedUnit[] {
  return snapshot.units.filter((u) => u.activity === "idle");
}

export function attackTarget(snapshot: AiSnapshot, config: EnemyConfig): Point {
  const yardDefs = config.structures.filter((s) => s.function === "yard").map((s) => s.id);
  const yard = snapshot.visibleEnemyStructures.find((s) => yardDefs.includes(s.defId));
  return yard ?? config.attackTarget;
}

function isNonNegativeSafeInteger(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0;
}

function waveGroups(config: EnemyConfig, shift: number): WaveConfig[] {
  const ticks = [...new Set(config.waves.map((w) => w.tick))].sort((a, b) => a - b);
  return ticks.map((tick) => ({
    tick: tick + shift,
    units: config.waves.filter((w) => w.tick === tick).flatMap((w) => w.units),
  }));
}

interface WaveState {
  memory: AiMemory;
  wave: WaveConfig | undefined;
}

function currentWave(config: EnemyConfig, memory: AiMemory): WaveState {
  if (!isNonNegativeSafeInteger(memory.launchedWaves)) return { memory, wave: undefined };
  const groups = waveGroups(config, waveShift(config, memory));
  const found = groups.findIndex((g, i) => i >= memory.launchedWaves && g.units.length > 0);
  const index = found < 0 ? Math.max(groups.length, memory.launchedWaves) : found;
  const wave = groups.at(index);
  const settled = index === memory.launchedWaves ? memory : { ...memory, launchedWaves: index };
  return { memory: settled, wave };
}

function graceOf(config: EnemyConfig): number {
  return isNonNegativeSafeInteger(config.graceTicks) ? config.graceTicks : DEFAULT_WAVE_GRACE_TICKS;
}

export function sentUnitIds(commands: readonly AiCommand[]): Set<number> {
  return new Set(commands.flatMap((c) => (c.type === "attackMove" ? c.unitIds : [])));
}

function selectWaveUnits(wantedDefIds: string[], available: OwnedUnit[]): number[] {
  const pool = [...available];
  const ids: number[] = [];
  for (const defId of wantedDefIds) {
    const index = pool.findIndex((u) => u.defId === defId);
    if (index < 0) continue;
    ids.push(...pool.splice(index, 1).map((u) => u.id));
  }
  return ids;
}

function isReadyToLaunch(
  idleCount: number,
  wave: WaveConfig,
  tick: number,
  grace: number,
): boolean {
  if (idleCount === 0) return false;
  return idleCount === wave.units.length || tick >= wave.tick + grace;
}

export interface WaveLaunch {
  commands: AiCommand[];
  state: WaveState;
}

function launchFrom(
  snapshot: AiSnapshot,
  config: EnemyConfig,
  tick: number,
  current: WaveState,
): WaveLaunch {
  const { wave } = current;
  if (wave === undefined || tick < wave.tick || !isGateOpen(config, current.memory)) {
    return { commands: [], state: current };
  }
  const unitIds = selectWaveUnits(wave.units, idleUnits(snapshot));
  if (!isReadyToLaunch(unitIds.length, wave, tick, graceOf(config))) {
    return { commands: [], state: current };
  }
  const target = attackTarget(snapshot, config);
  const advanced = trackLaunch(
    { ...current.memory, launchedWaves: current.memory.launchedWaves + 1 },
    config,
    snapshot,
    unitIds,
  );
  return {
    commands: [{ type: "attackMove", unitIds, x: target.x, y: target.y }],
    state: currentWave(config, advanced),
  };
}

export function planWaveLaunch(
  snapshot: AiSnapshot,
  config: EnemyConfig,
  tick: number,
  memory: AiMemory,
): WaveLaunch {
  return launchFrom(snapshot, config, tick, currentWave(config, memory));
}

export function planWaveStocking(
  snapshot: AiSnapshot,
  config: EnemyConfig,
  launch: WaveLaunch,
): AiCommand[] {
  const { wave } = launch.state;
  if (wave === undefined || !isBuildOrderDone(snapshot, config)) return [];
  const sent = sentUnitIds(launch.commands);
  const have = countById([
    ...idleUnits(snapshot)
      .filter((u) => !sent.has(u.id))
      .map((u) => u.defId),
    ...snapshot.pendingUnits.map((p) => p.defId),
  ]);
  const missing = wave.units.find((id) => !takeOne(have, id));
  return missing === undefined ? [] : planUnitQueue(snapshot, config, missing);
}
