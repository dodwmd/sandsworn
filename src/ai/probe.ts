import { countById, takeOne } from "./counts";
import { isGateOpen } from "./gate";
import { planUnitQueue } from "./production";
import { attackTarget } from "./waves";
import type {
  AiCommand,
  AiMemory,
  AiSnapshot,
  EnemyConfig,
  OwnedUnit,
  ProbeMemory,
  RestraintConfig,
} from "./types";

export const MAX_PROBE_FAILURES = 3;

export interface ProbePlan {
  launch: AiCommand[];
  stocking: AiCommand[];
  memory: AiMemory;
}

function isNearOwnStructure(snapshot: AiSnapshot, unit: OwnedUnit, radius: number): boolean {
  return snapshot.structures.some(
    (s) => Math.max(Math.abs(s.x - unit.x), Math.abs(s.y - unit.y)) <= radius,
  );
}

function stalledAtHome(
  snapshot: AiSnapshot,
  sent: readonly number[],
  restraint: RestraintConfig,
): number[] {
  return snapshot.units
    .filter((u) => sent.includes(u.id) && u.activity === "idle")
    .filter((u) => isNearOwnStructure(snapshot, u, restraint.homeRadius))
    .map((u) => u.id);
}

function pickReady(wanted: readonly string[], idle: readonly OwnedUnit[]): number[] | undefined {
  const pool = [...idle];
  const ids: number[] = [];
  for (const defId of wanted) {
    const index = pool.findIndex((u) => u.defId === defId);
    if (index < 0) return undefined;
    ids.push(...pool.splice(index, 1).map((u) => u.id));
  }
  return ids;
}

function stockMissing(
  snapshot: AiSnapshot,
  config: EnemyConfig,
  wanted: string[],
  idle: readonly OwnedUnit[],
): AiCommand[] {
  const have = countById([
    ...idle.map((u) => u.defId),
    ...snapshot.pendingUnits.map((p) => p.defId),
  ]);
  const missing = wanted.find((id) => !takeOne(have, id));
  return missing === undefined ? [] : planUnitQueue(snapshot, config, missing);
}

function settle(
  snapshot: AiSnapshot,
  restraint: RestraintConfig,
  previous: ProbeMemory | undefined,
): { away: boolean; failed: readonly number[] } {
  const sent = previous?.sent ?? [];
  const stalled = stalledAtHome(snapshot, sent, restraint);
  return {
    away: sent.length > 0 && stalled.length === 0,
    failed: [...(previous?.failed ?? []), ...stalled],
  };
}

export function planProbe(
  snapshot: AiSnapshot,
  config: EnemyConfig,
  tick: number,
  memory: AiMemory,
): ProbePlan {
  const { restraint } = config;
  const probe = restraint?.probe;
  const nothing = { launch: [], stocking: [], memory };
  if (restraint === undefined || probe === undefined || tick < probe.tick) return nothing;
  if (isGateOpen(config, memory)) return nothing;
  const state = settle(snapshot, restraint, memory.probe);
  if (state.away || state.failed.length >= MAX_PROBE_FAILURES) return nothing;
  const idle = snapshot.units.filter((u) => u.activity === "idle" && !state.failed.includes(u.id));
  const ready = pickReady(probe.units, idle);
  if (ready === undefined) {
    const stocking = stockMissing(snapshot, config, probe.units, idle);
    return {
      launch: [],
      stocking,
      memory: { ...memory, probe: { sent: [], failed: state.failed } },
    };
  }
  const target = attackTarget(snapshot, config);
  return {
    launch: [{ type: "attackMove", unitIds: ready, x: target.x, y: target.y }],
    stocking: [],
    memory: { ...memory, probe: { sent: ready, failed: state.failed } },
  };
}
