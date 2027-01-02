import type { StructureDef, UnitDef } from "../data/schema";

export interface Point {
  x: number;
  y: number;
}

export type AiCommand =
  | { type: "queueStructure"; player: number; structureId: string }
  | { type: "placeStructure"; player: number; structureId: string; x: number; y: number }
  | { type: "placeSlab"; player: number; x: number; y: number }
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
  /** True while the unit's weapon is cooling down from a shot, so it is already in a fight. */
  firing: boolean;
}

interface VisibleEnemyStructure extends Point {
  id: number;
  defId: string;
}

interface ReadyStructure {
  id: number;
  defId: string;
}

export interface PendingItem {
  id?: number;
  defId: string;
  remaining: number;
  producerId?: number;
}

export interface ProbeUnit {
  readonly id: number;
  readonly defId: string;
}

/** Moves forward only: not sent, sent (waiting for the next think), then left or failed. */
export interface ProbeMemory {
  /** Set once the sent unit was seen away, busy or gone; the probe is never looked at again. */
  readonly left: boolean;
  /** Units ordered out on the last launch, checked once on the next think. */
  readonly sent: readonly ProbeUnit[];
  /** Ids of units that were ordered out and stayed home. */
  readonly failed: readonly number[];
}

export interface WaveMemory {
  /** The units of the latest launched wave, matched by id and def so a reused id is not a survivor. */
  readonly units: readonly ProbeUnit[];
  readonly size: number;
  /** Set once the wave retreated or died; it is not commanded again until the next wave launches. */
  readonly spent: boolean;
  /** Counts glint patrol orders so the wave walks the seen fields in turn. */
  readonly patrolStep: number;
}

export interface AiMemory {
  readonly launchedWaves: number;
  readonly wave?: WaveMemory;
  /** Structure hit points seen on the last think, keyed by structure id. */
  readonly structureHealth?: Readonly<Record<number, number>>;
  readonly contactTick?: number;
  readonly probe?: ProbeMemory;
}

export const EMPTY_AI_MEMORY: AiMemory = { launchedWaves: 0 };

export interface AiPlan {
  commands: AiCommand[];
  memory: AiMemory;
}

/**
 * Rules the sim adapter must satisfy:
 * - supplies already excludes amounts spent on in-progress items; each pending
 *   entry carries only the cost still to be deducted, so the AI never guesses
 *   what the sim took;
 * - every readyStructures entry is also listed in pendingStructures by defId
 *   with remaining 0 (fully paid, waiting for placement);
 * - placementSites is keyed by ready structure id;
 * - unplaceableStructures lists structure def ids that have no free site now, after the
 *   sites that queued and ready structures will take are set aside;
 * - slabSites names, for each structure def id in unplaceableStructures that slab could make room
 *   for, the one tile to lay next: bare rock the seat can see, edge to edge with slab it can see
 *   that joins its own structures, free of units, inside a block that keeps its refineries' way out;
 * - slabCost is what one slab tile costs;
 * - queueLimit is how many items one production queue holds; a full queue rejects more;
 * - points are whole tile numbers inside the map;
 * - glintSites are already filtered by fog of war;
 * - structureHealth holds the current hit points of every own structure, keyed by structure id;
 * - engaged is true once another real seat has damaged a structure or unit of this seat anywhere
 *   except inside that seat's own home radius (never reset); damage the AI itself deals never sets it;
 * - attackMove and harvest make a unit leave the idle activity;
 * - a newly produced unit is idle until it gets an order (a rally point move
 *   must not report it busy, or stocking queues extras forever).
 */
export interface AiSnapshot {
  player: number;
  supplies: number;
  structures: OwnedStructure[];
  units: OwnedUnit[];
  pendingStructures: PendingItem[];
  readyStructures: ReadyStructure[];
  pendingUnits: PendingItem[];
  placementSites: Partial<Record<number, Point>>;
  unplaceableStructures: string[];
  slabSites: Partial<Record<string, Point>>;
  slabCost: number;
  queueLimit: number;
  glintSites: Point[];
  visibleEnemyStructures: VisibleEnemyStructure[];
  structureHealth: Record<number, number>;
  engaged: boolean;
}

export interface WaveConfig {
  tick: number;
  units: string[];
}

export interface SurplusConfig {
  bankThreshold: number;
  maxSpareUnits: number;
  units: string[];
}

export const NO_SURPLUS: SurplusConfig = { bankThreshold: 0, maxSpareUnits: 0, units: [] };

export interface RestraintConfig {
  homeRadius: number;
  fallbackTick: number;
  probe?: { tick: number; units: string[] };
  defence?: { structure: string; max: number };
}

interface ResponseConfig {
  /** Whole percent of a launched wave that may fall before the survivors withdraw. */
  retreatLossPercent: number;
  /** Tiles, Chebyshev, around an attacked structure within which idle units answer. */
  defenceRadius: number;
}

export interface EnemyConfig {
  buildOrder: string[];
  waves: WaveConfig[];
  structures: Pick<StructureDef, "id" | "cost" | "requires" | "function" | "produces">[];
  units: Pick<UnitDef, "id" | "cost" | "class">[];
  attackTarget: Point;
  surplus: SurplusConfig;
  /**
   * Non-negative safe integer set by `enemyConfigFromLevel`: ticks after a wave's
   * tick before a partial force may launch. Any other value falls back to
   * DEFAULT_WAVE_GRACE_TICKS.
   */
  readonly graceTicks: number;
  /** Absent means the first wave is not gated and no probe is sent. */
  readonly restraint?: RestraintConfig;
  /** Absent means waves are not tracked and nothing retreats, retargets or defends. */
  readonly response?: ResponseConfig;
}

export const DEFAULT_WAVE_GRACE_TICKS = 600;
