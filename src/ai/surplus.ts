import { availableSupplies } from "./budget";
import { isBuildOrderDone } from "./buildOrder";
import { countById } from "./counts";
import { hasArrived } from "./distance";
import { planUnitQueue } from "./production";
import { isGateOpen } from "./gate";
import { attackTarget, sentUnitIds, type WaveLaunch } from "./waves";
import type { AiCommand, AiSnapshot, EnemyConfig, OwnedUnit, WaveConfig } from "./types";

interface SpareForce {
  idle: OwnedUnit[];
  building: string[];
}

function removeFirst<T>(items: T[], matches: (item: T) => boolean): void {
  const index = items.findIndex(matches);
  if (index >= 0) items.splice(index, 1);
}

function setAsideForWave(force: SpareForce, wave: WaveConfig | undefined): void {
  for (const defId of wave?.units ?? []) {
    const idleHit = force.idle.some((u) => u.defId === defId);
    if (idleHit) removeFirst(force.idle, (u) => u.defId === defId);
    else removeFirst(force.building, (id) => id === defId);
  }
}

function spareForce(snapshot: AiSnapshot, config: EnemyConfig, launch: WaveLaunch): SpareForce {
  const { units } = config.surplus;
  const sent = sentUnitIds(launch.commands);
  const force = {
    idle: snapshot.units.filter(
      (u) => u.activity === "idle" && !sent.has(u.id) && units.includes(u.defId),
    ),
    building: snapshot.pendingUnits.map((p) => p.defId).filter((id) => units.includes(id)),
  };
  setAsideForWave(force, launch.state.wave);
  return force;
}

function sizeOf(force: SpareForce): number {
  return force.idle.length + force.building.length;
}

function leastHeldFirst(force: SpareForce, units: readonly string[]): string[] {
  const held = countById([...force.idle.map((u) => u.defId), ...force.building]);
  const count = (id: string): number => held.get(id) ?? 0;
  return units
    .map((id, order) => ({ id, order }))
    .sort((a, b) => count(a.id) - count(b.id) || a.order - b.order)
    .map(({ id }) => id);
}

function firstWaveTick(config: EnemyConfig): number {
  return config.waves.length === 0 ? 0 : Math.min(...config.waves.map((w) => w.tick));
}

export function planSurplusStocking(
  snapshot: AiSnapshot,
  config: EnemyConfig,
  launch: WaveLaunch,
): AiCommand[] {
  const { bankThreshold, maxSpareUnits, units } = config.surplus;
  if (availableSupplies(snapshot) <= bankThreshold || !isBuildOrderDone(snapshot, config)) {
    return [];
  }
  const force = spareForce(snapshot, config, launch);
  if (sizeOf(force) >= maxSpareUnits) return [];
  for (const unitId of leastHeldFirst(force, units)) {
    const queue = planUnitQueue(snapshot, config, unitId);
    if (queue.length > 0) return queue;
  }
  return [];
}

export function planSurplusLaunch(
  snapshot: AiSnapshot,
  config: EnemyConfig,
  tick: number,
  launch: WaveLaunch,
): AiCommand[] {
  const { idle } = spareForce(snapshot, config, launch);
  const isFull = config.surplus.maxSpareUnits > 0 && idle.length >= config.surplus.maxSpareUnits;
  const held = !isGateOpen(config, launch.state.memory);
  if (!isFull || held || tick < firstWaveTick(config)) return [];
  const target = attackTarget(snapshot, config);
  const marching = idle.filter((u) => !hasArrived(u, target));
  if (marching.length === 0) return [];
  return [{ type: "attackMove", unitIds: marching.map((u) => u.id), x: target.x, y: target.y }];
}
