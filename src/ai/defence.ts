import { availableSupplies } from "./budget";
import { isBuildOrderDone } from "./buildOrder";
import { isGateOpen } from "./gate";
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
  return snapshot.structures.find((s) => snapshot.structureHealth[s.id] < (before[s.id] ?? 0));
}

function isFighter(config: EnemyConfig, unit: OwnedUnit): boolean {
  return config.units.find((u) => u.id === unit.defId)?.class !== "harvester";
}

function isWithin(a: Point, b: Point, radius: number): boolean {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) <= radius;
}

function respondingUnits(
  snapshot: AiSnapshot,
  config: EnemyConfig,
  memory: AiMemory,
  busyIds: ReadonlySet<number>,
): OwnedUnit[] {
  const attacked = attackedStructure(snapshot, memory);
  const radius = config.response?.defenceRadius;
  if (attacked === undefined || radius === undefined) return [];
  const waveIds = new Set(memory.wave?.spent === false ? memory.wave.units.map((u) => u.id) : []);
  return snapshot.units.filter(
    (u) =>
      u.activity === "idle" &&
      isFighter(config, u) &&
      !busyIds.has(u.id) &&
      !waveIds.has(u.id) &&
      isWithin(u, attacked, radius),
  );
}

export function planDefenceResponse(
  snapshot: AiSnapshot,
  config: EnemyConfig,
  memory: AiMemory,
  busyIds: ReadonlySet<number>,
): { commands: AiCommand[]; memory: AiMemory } {
  if (config.response === undefined) return { commands: [], memory };
  const attacked = attackedStructure(snapshot, memory);
  const units = respondingUnits(snapshot, config, memory, busyIds);
  const next = { ...memory, structureHealth: snapshot.structureHealth };
  if (attacked === undefined || units.length === 0) return { commands: [], memory: next };
  const unitIds = units.map((u) => u.id);
  return {
    commands: [{ type: "attackMove", unitIds, x: attacked.x, y: attacked.y }],
    memory: next,
  };
}
