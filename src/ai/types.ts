import type { StructureDef, UnitDef } from "../data/schema";

export interface Point {
  x: number;
  y: number;
}

export type AiCommand =
  | { type: "queueStructure"; player: number; structureId: string }
  | { type: "placeStructure"; player: number; structureId: string; x: number; y: number }
  | { type: "queueUnit"; player: number; producerId: number; unitId: string }
  | { type: "harvest"; unitIds: number[]; x: number; y: number }
  | { type: "attackMove"; unitIds: number[]; x: number; y: number };

type UnitActivity = "idle" | "harvesting" | "busy";

export interface OwnedStructure extends Point {
  id: number;
  defId: string;
}

export interface OwnedUnit extends Point {
  id: number;
  defId: string;
  activity: UnitActivity;
}

interface VisibleEnemyStructure extends Point {
  id: number;
  defId: string;
}

interface ReadyStructure {
  id: number;
  defId: string;
}

/**
 * Rules the sim adapter must satisfy:
 * - every readyStructures entry is also listed in pendingStructures by defId;
 * - placementSites is keyed by ready structure id;
 * - points are whole tile numbers inside the map;
 * - glintSites are already filtered by fog of war;
 * - attackMove and harvest make a unit leave the idle activity.
 */
export interface AiSnapshot {
  player: number;
  supplies: number;
  structures: OwnedStructure[];
  units: OwnedUnit[];
  pendingStructures: string[];
  readyStructures: ReadyStructure[];
  pendingUnits: string[];
  placementSites: Partial<Record<number, Point>>;
  glintSites: Point[];
  visibleEnemyStructures: VisibleEnemyStructure[];
}

interface WaveConfig {
  tick: number;
  units: string[];
}

export interface EnemyConfig {
  buildOrder: string[];
  waves: WaveConfig[];
  structures: Pick<StructureDef, "id" | "cost" | "requires" | "function" | "produces">[];
  units: Pick<UnitDef, "id" | "cost" | "class">[];
  attackTarget: Point;
}
