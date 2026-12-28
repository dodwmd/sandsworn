import { tileAt, type TiledMap } from "./mapPoints";

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

function tilesOf(rect: Rect): { x: number; y: number }[] {
  const tiles: { x: number; y: number }[] = [];
  for (let y = rect.y; y < rect.y + rect.h; y++) {
    for (let x = rect.x; x < rect.x + rect.w; x++) tiles.push({ x, y });
  }
  return tiles;
}

function isOutside(map: TiledMap, rect: Rect): boolean {
  return rect.x + rect.w > map.width || rect.y + rect.h > map.height;
}

function isSlabbed(slabs: readonly Rect[], tile: { x: number; y: number }): boolean {
  return slabs.some((slab) => overlaps(slab, { ...tile, w: 1, h: 1 }));
}

export function placementProblem(
  map: TiledMap,
  slabs: readonly Rect[],
  rect: Rect,
): string | undefined {
  if (isOutside(map, rect)) return "is outside the map";
  const tiles = tilesOf(rect);
  if (tiles.some((tile) => tileAt(map, tile) !== "rock")) return "is not on rock";
  if (tiles.some((tile) => !isSlabbed(slabs, tile))) return "is not on a starting slab";
  return undefined;
}
