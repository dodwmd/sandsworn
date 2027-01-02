import { availableSupplies } from "./budget";
import { isBuildOrderDone } from "./buildOrder";
import { chebyshev, hasArrived } from "./distance";
import { isGateOpen } from "./gate";
import { structureQueueHasRoom } from "./queueRoom";
import type {
  AiCommand,
  AiMemory,
  AiSnapshot,
  EnemyConfig,
  OwnedStructure,
  OwnedUnit,
  Point,
} from "./types";

type StructureEntry = EnemyConfig["structures"][number];

function countOf(snapshot: AiSnapshot, structureId: string): number {
  const owned = snapshot.structures.filter((s) => s.defId === structureId).length;
  return owned + snapshot.pendingStructures.filter((s) => s.defId === structureId).length;
}

function canQueue(snapshot: AiSnapshot, config: EnemyConfig, def: StructureEntry): boolean {
  const supplies = availableSupplies(snapshot);
  const owned = new Set(snapshot.structures.map((s) => s.defId));
  return (
    isBuildOrderDone(snapshot, config) &&
    structureQueueHasRoom(snapshot) &&
    supplies > config.surplus.bankThreshold &&
    supplies >= def.cost &&
    def.requires.every((id) => owned.has(id)) &&
    !snapshot.unplaceableStructures.includes(def.id)
  );
}

export function planDefence(
  snapshot: AiSnapshot,
  config: EnemyConfig,
  memory: AiMemory,
): AiCommand[] {
  const defence = config.restraint?.defence;
  const def = config.structures.find((s) => s.id === defence?.structure);
  if (defence === undefined || def === undefined || isGateOpen(config, memory)) return [];
  if (countOf(snapshot, def.id) >= defence.max || !canQueue(snapshot, config, def)) return [];
  return [{ type: "queueStructure", player: snapshot.player, structureId: def.id }];
}

function attackedStructure(snapshot: AiSnapshot, memory: AiMemory): OwnedStructure | undefined {
  const before = memory.structureHealth;
  if (before === undefined) return undefined;
  return snapshot.structures.find((s) => {
    const earlier = before[s.id] as number | undefined;
    return earlier !== undefined && snapshot.structureHealth[s.id] < earlier;
  });
}

const FIGHTER_CLASSES: readonly string[] = ["infantry", "vehicle"];

function isFighter(config: EnemyConfig, unit: OwnedUnit): boolean {
  const unitClass = config.units.find((u) => u.id === unit.defId)?.class;
  return unitClass !== undefined && FIGHTER_CLASSES.includes(unitClass);
}

function respondingUnits(
  snapshot: AiSnapshot,
  config: EnemyConfig,
  around: { at: Point; radius: number; waveIds: ReadonlySet<number> },
  busyIds: ReadonlySet<number>,
): OwnedUnit[] {
  return snapshot.units.filter(
    (u) =>
      u.activity === "idle" &&
      !u.firing &&
      isFighter(config, u) &&
      !busyIds.has(u.id) &&
      !around.waveIds.has(u.id) &&
      !hasArrived(u, around.at) &&
      chebyshev(u, around.at) <= around.radius,
  );
}

function liveWaveIds(memory: AiMemory): Set<number> {
  const wave = memory.wave;
  return new Set(wave === undefined || wave.spent ? [] : wave.units.map((u) => u.id));
}

export function planDefenceResponse(
  snapshot: AiSnapshot,
  config: EnemyConfig,
  memory: AiMemory,
  busyIds: ReadonlySet<number>,
): { commands: AiCommand[]; memory: AiMemory } {
  if (config.response === undefined) return { commands: [], memory };
  const next = { ...memory, structureHealth: snapshot.structureHealth };
  const attacked = attackedStructure(snapshot, memory);
  if (attacked === undefined) return { commands: [], memory: next };
  const radius = config.response.defenceRadius;
  const around = { at: attacked, radius, waveIds: liveWaveIds(memory) };
  const units = respondingUnits(snapshot, config, around, busyIds);
  if (units.length === 0) return { commands: [], memory: next };
  const unitIds = units.map((u) => u.id);
  return {
    commands: [{ type: "attackMove", unitIds, x: attacked.x, y: attacked.y }],
    memory: next,
  };
}
