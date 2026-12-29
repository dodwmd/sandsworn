import type { RejectReason } from "./commands";
import type { BoardStructure, DockBoard } from "./dockBoard";
import { DockRing, tilesAt } from "./dockRing";
import type { Footprint } from "./footprints";
import { canPlaceStructure } from "./placement";

export interface PlacementBoard extends DockBoard {
  readonly occupied: ReadonlySet<number>;
}

export interface PlacementSite {
  readonly defId: string;
  readonly owner: number;
  readonly origin: { readonly x: number; readonly y: number };
  readonly size: Footprint;
}

export type PlacementDetail =
  "outOfBounds" | "noSlab" | "blockedByUnit" | "blockedByStructure" | "sealsRefinery";

export type PlacementVerdict =
  | { readonly reason: null; readonly bad: readonly [] }
  | {
      readonly reason: RejectReason;
      readonly detail: PlacementDetail;
      readonly bad: readonly number[];
    };

const PLACEABLE: PlacementVerdict = { reason: null, bad: [] };

function structureTilesOf(
  board: PlacementBoard,
  structures: readonly BoardStructure[],
): Set<number> {
  const tiles = new Set<number>();
  for (const { origin, size } of structures) {
    for (const index of tilesAt(board.grid, origin, size)) tiles.add(index);
  }
  return tiles;
}

function blockerDetail(board: PlacementBoard, bad: readonly number[]): PlacementDetail {
  const structureTiles = structureTilesOf(board, board.structures);
  return bad.some((index) => structureTiles.has(index)) ? "blockedByStructure" : "blockedByUnit";
}

function fitVerdict(board: PlacementBoard, site: PlacementSite): PlacementVerdict {
  const footprint = { ...site.origin, ...site.size };
  const fit = canPlaceStructure(board.grid, footprint, (index) => board.occupied.has(index));
  if (fit.ok) return PLACEABLE;
  const whole = tilesAt(board.grid, site.origin, site.size);
  if (fit.reason === "outOfBounds") {
    return { reason: "invalidTile", detail: "outOfBounds", bad: whole };
  }
  const detail = fit.reason === "noSlab" ? "noSlab" : blockerDetail(board, fit.tiles);
  return { reason: "invalidTile", detail, bad: fit.tiles };
}

export function judgePlacement(board: PlacementBoard, site: PlacementSite): PlacementVerdict {
  const fit = fitVerdict(board, site);
  if (fit.reason) return fit;
  const keepsDocks = new DockRing(board, site.owner).keepsDocksOpen(
    site.defId,
    site.origin,
    site.size,
  );
  if (keepsDocks) return PLACEABLE;
  const bad = tilesAt(board.grid, site.origin, site.size);
  return { reason: "blocksRefineryDock", detail: "sealsRefinery", bad };
}
