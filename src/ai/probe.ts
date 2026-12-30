import { countById, takeOne } from "./counts";
import { isGateOpen } from "./gate";
import { planUnitQueue } from "./production";
import { attackTarget } from "./waves";
import type { AiCommand, AiMemory, AiSnapshot, EnemyConfig, OwnedUnit } from "./types";

export interface ProbePlan {
  launch: AiCommand[];
  stocking: AiCommand[];
  memory: AiMemory;
}

function isDue(config: EnemyConfig, memory: AiMemory, tick: number): boolean {
  const probe = config.restraint?.probe;
  return (
    probe !== undefined &&
    tick >= probe.tick &&
    memory.probeSent !== true &&
    !isGateOpen(config, memory)
  );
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

function stockMissing(snapshot: AiSnapshot, config: EnemyConfig, wanted: string[]): AiCommand[] {
  const have = countById([
    ...snapshot.units.filter((u) => u.activity === "idle").map((u) => u.defId),
    ...snapshot.pendingUnits.map((p) => p.defId),
  ]);
  const missing = wanted.find((id) => !takeOne(have, id));
  return missing === undefined ? [] : planUnitQueue(snapshot, config, missing);
}

export function planProbe(
  snapshot: AiSnapshot,
  config: EnemyConfig,
  tick: number,
  memory: AiMemory,
): ProbePlan {
  const probe = config.restraint?.probe;
  const idle = snapshot.units.filter((u) => u.activity === "idle");
  if (probe === undefined || !isDue(config, memory, tick)) {
    return { launch: [], stocking: [], memory };
  }
  const ready = pickReady(probe.units, idle);
  if (ready === undefined) {
    return { launch: [], stocking: stockMissing(snapshot, config, probe.units), memory };
  }
  const target = attackTarget(snapshot, config);
  return {
    launch: [{ type: "attackMove", unitIds: ready, x: target.x, y: target.y }],
    stocking: [],
    memory: { ...memory, probeSent: true },
  };
}
