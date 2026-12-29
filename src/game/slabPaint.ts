import type { PlacementArea } from "../render/ghost";
import { TICKS_PER_SECOND } from "../shared/tickRate";
import { canBuildSlab } from "../sim/placement";
import { Grid } from "../sim/terrain";
import type { LevelTerrain } from "./levelTerrain";
import { placementReasonText } from "./placementReason";
import type { SnapshotMessage } from "./protocol";

const PENDING_TICKS = TICKS_PER_SECOND;

export interface SlabPaint {
  areaFor(snapshot: SnapshotMessage): PlacementArea;
  isLaid(x: number, y: number): boolean;
  lay(x: number, y: number, tick: number): void;
  endStroke(): void;
  describe(reason: string | undefined): string;
}

function laidOn(level: LevelTerrain, pending: Map<number, number>): Grid {
  const grid = new Grid(level.width, level.height);
  grid.terrains.set(level.terrain);
  grid.slabs.set(level.slab);
  for (const index of pending.keys()) grid.slabs[index] = 1;
  return grid;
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

export function createSlabPaint(level: LevelTerrain, slabCost: number): SlabPaint {
  const pending = new Map<number, number>();
  let stroke = 0;
  return {
    areaFor(snapshot) {
      forgetSettled(level, pending, snapshot.tick);
      const grid = laidOn(level, pending);
      const affordable = tilesAffordable(snapshot, slabCost, pending.size) > 0;
      return {
        width: level.width,
        height: level.height,
        judge(x, y) {
          if (!grid.inBounds(x, y)) return { bad: [], reason: "outOfBounds" };
          if (pending.has(grid.idx(x, y))) return { bad: [], reason: undefined };
          const verdict = canBuildSlab(grid, x, y);
          if (!affordable) return { bad: [grid.idx(x, y)], reason: "notEnoughSupplies" };
          if (!verdict.ok) return { bad: [grid.idx(x, y)], reason: verdict.reason };
          return { bad: [], reason: undefined };
        },
      };
    },
    isLaid: (x, y) => pending.has(y * level.width + x),
    lay(x, y, tick) {
      pending.set(y * level.width + x, tick);
      stroke++;
    },
    endStroke() {
      stroke = 0;
    },
    describe(reason) {
      if (reason !== undefined && (stroke === 0 || reason === "notEnoughSupplies")) {
        return placementReasonText(reason);
      }
      if (stroke === 0) return `Concrete slab: ${String(slabCost)} glint`;
      const noun = stroke === 1 ? "tile" : "tiles";
      return `${String(stroke)} slab ${noun}: ${String(stroke * slabCost)} glint`;
    },
  };
}
