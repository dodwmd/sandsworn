import type { PlacementArea } from "../render/ghost";
import { VISIBLE } from "../shared/fogState";
import { TICKS_PER_SECOND } from "../shared/tickRate";
import { canBuildSlab, type TileSight } from "../sim/placement";
import { levelGrid } from "./levelGrid";
import type { LevelTerrain } from "./levelTerrain";
import { placementReasonText } from "./placementReason";
import type { SnapshotMessage } from "./protocol";

const PENDING_TICKS = TICKS_PER_SECOND;

export interface SlabPaint {
  areaFor(snapshot: SnapshotMessage): PlacementArea;
  isLaid(x: number, y: number): boolean;
  lay(x: number, y: number, tick: number): void;
  describe(reason: string | undefined, laidInStroke: number): string;
}

function forgetSettled(level: LevelTerrain, pending: Map<number, number>, tick: number): void {
  for (const [index, laidAt] of pending) {
    if (level.slab[index] === 1 || tick - laidAt > PENDING_TICKS) pending.delete(index);
  }
}

function tilesAffordable(snapshot: SnapshotMessage, slabCost: number, inFlight: number): number {
  const { supplies, committed } = snapshot.hud;
  return Math.floor((supplies - committed) / slabCost) - inFlight;
}

function sightOf(snapshot: SnapshotMessage, width: number): TileSight {
  const { vis } = snapshot;
  return (x, y) => vis.length === 0 || vis[y * width + x] === VISIBLE;
}

export function createSlabPaint(level: LevelTerrain, slabCost: number): SlabPaint {
  const pending = new Map<number, number>();
  return {
    areaFor(snapshot) {
      forgetSettled(level, pending, snapshot.tick);
      const grid = levelGrid(level, pending.keys());
      const sees = sightOf(snapshot, level.width);
      const affordable = tilesAffordable(snapshot, slabCost, pending.size) > 0;
      return {
        width: level.width,
        height: level.height,
        judge(x, y) {
          if (!grid.inBounds(x, y)) return { bad: [], reason: "outOfBounds" };
          if (pending.has(grid.idx(x, y))) return { bad: [], reason: undefined };
          const verdict = canBuildSlab(grid, x, y, sees);
          if (!affordable) return { bad: [grid.idx(x, y)], reason: "notEnoughSupplies" };
          if (!verdict.ok) return { bad: [grid.idx(x, y)], reason: verdict.reason };
          return { bad: [], reason: undefined };
        },
      };
    },
    isLaid: (x, y) => pending.has(y * level.width + x),
    lay(x, y, tick) {
      pending.set(y * level.width + x, tick);
    },
    describe(reason, stroke) {
      if (reason !== undefined && (stroke === 0 || reason === "notEnoughSupplies")) {
        return placementReasonText(reason);
      }
      if (stroke === 0) return `Concrete slab: ${String(slabCost)} glint`;
      const noun = stroke === 1 ? "tile" : "tiles";
      return `${String(stroke)} slab ${noun}: ${String(stroke * slabCost)} glint`;
    },
  };
}
