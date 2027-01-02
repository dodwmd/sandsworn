import { planEnemyCommands } from "../../../src/ai/enemy";
import { DEFAULT_WAVE_GRACE_TICKS, EMPTY_AI_MEMORY, NO_SURPLUS } from "../../../src/ai/types";
import type {
  AiCommand,
  AiMemory,
  AiSnapshot,
  EnemyConfig,
  OwnedStructure,
  OwnedUnit,
  PendingItem,
} from "../../../src/ai/types";

export const config: EnemyConfig = {
  buildOrder: ["power", "refinery", "barracks"],
  waves: [
    { tick: 600, units: ["infantry", "infantry", "scout-buggy"] },
    { tick: 1300, units: ["medium-tank"] },
  ],
  structures: [
    { id: "yard", cost: 0, requires: [], function: "yard", produces: [] },
    { id: "power", cost: 120, requires: ["yard"], function: "power", produces: [] },
    { id: "refinery", cost: 300, requires: ["power"], function: "refinery", produces: [] },
    {
      id: "barracks",
      cost: 200,
      requires: ["power"],
      function: "barracks",
      produces: ["infantry"],
    },
    {
      id: "factory",
      cost: 400,
      requires: ["refinery"],
      function: "factory",
      produces: ["scout-buggy", "harvester", "medium-tank"],
    },
  ],
  units: [
    {
      id: "infantry",
      cost: 50,
      class: "infantry",
    },
    {
      id: "scout-buggy",
      cost: 90,
      class: "vehicle",
    },
    {
      id: "medium-tank",
      cost: 250,
      class: "vehicle",
    },
    { id: "harvester", cost: 150, class: "harvester" },
  ],
  attackTarget: { x: 11, y: 57 },
  surplus: NO_SURPLUS,
  graceTicks: DEFAULT_WAVE_GRACE_TICKS,
};

export function snapshot(overrides: Partial<AiSnapshot> = {}): AiSnapshot {
  return {
    player: 2,
    supplies: 1000,
    structures: [{ id: 7, defId: "yard", x: 83, y: 14 }],
    units: [],
    pendingStructures: [],
    readyStructures: [],
    pendingUnits: [],
    placementSites: {},
    unplaceableStructures: [],
    slabSites: {},
    slabCost: 20,
    queueLimit: 5,
    glintSites: [],
    visibleEnemyStructures: [],
    structureHealth: {},
    engaged: false,
    ...overrides,
  };
}

export function unit(
  id: number,
  defId: string,
  activity: OwnedUnit["activity"] = "idle",
): OwnedUnit {
  return { id, defId, x: 70 + id, y: 20 + id, activity, firing: false };
}

export const built = (...defIds: string[]): OwnedStructure[] => [
  { id: 7, defId: "yard", x: 83, y: 14 },
  ...defIds.map((defId, i) => ({ id: 20 + i, defId, x: 80 - i, y: 17 + i })),
];

export function plan(
  snap: AiSnapshot,
  cfg: EnemyConfig,
  tick: number,
  memory: AiMemory = EMPTY_AI_MEMORY,
): AiCommand[] {
  return planEnemyCommands(snap, cfg, tick, memory).commands;
}

export const pending = (defId: string, remaining = 0): PendingItem => ({ defId, remaining });
