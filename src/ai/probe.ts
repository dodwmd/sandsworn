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
  ProbeUnit,
  RestraintConfig,
} from "./types";

const MAX_PROBE_FAILURES = 3;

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
  sent: readonly ProbeUnit[],
  restraint: RestraintConfig,
): number[] {
  return sent
    .filter((probe) =>
      snapshot.units.some(
        (u) =>
          u.id === probe.id &&
          u.defId === probe.defId &&
          u.activity === "idle" &&
          isNearOwnStructure(snapshot, u, restraint.homeRadius),
      ),
    )
    .map((probe) => probe.id);
}

function pickReady(wanted: readonly string[], idle: readonly OwnedUnit[]): ProbeUnit[] | undefined {
  const pool = [...idle];
  const picked: ProbeUnit[] = [];
  for (const defId of wanted) {
    const index = pool.findIndex((u) => u.defId === defId);
    if (index < 0) return undefined;
    picked.push(...pool.splice(index, 1).map((u) => ({ id: u.id, defId: u.defId })));
  }
  return picked;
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

const NOT_SENT: ProbeMemory = { left: false, sent: [], failed: [] };

/** Moves forward only: once the probe left or died it is never re-read, so a reused id is harmless. */
function settle(
  snapshot: AiSnapshot,
  restraint: RestraintConfig,
  previous: ProbeMemory = NOT_SENT,
): ProbeMemory {
  if (previous.left || previous.sent.length === 0) return previous;
  const stalled = stalledAtHome(snapshot, previous.sent, restraint);
  if (stalled.length === 0) return { left: true, sent: [], failed: previous.failed };
  return { left: false, sent: [], failed: [...previous.failed, ...stalled] };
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
  const settled = { ...memory, probe: state };
  if (state.left || state.failed.length >= MAX_PROBE_FAILURES)
    return { ...nothing, memory: settled };
  const idle = snapshot.units.filter((u) => u.activity === "idle" && !state.failed.includes(u.id));
  const ready = pickReady(probe.units, idle);
  if (ready === undefined) {
    const stocking = stockMissing(snapshot, config, probe.units, idle);
    return { launch: [], stocking, memory: settled };
  }
  const target = attackTarget(snapshot, config);
  return {
    launch: [{ type: "attackMove", unitIds: ready.map((u) => u.id), x: target.x, y: target.y }],
    stocking: [],
    memory: { ...memory, probe: { ...state, sent: ready } },
  };
}
