import { HIDDEN, VISIBLE } from "../shared/fogState";
import type { Size } from "../shared/size";
import { drawOutline } from "./minimapOutline";

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Rect extends Point, Size {}

type Rgb = readonly [number, number, number];

interface MinimapEntity {
  readonly cellX: number;
  readonly cellY: number;
  readonly owner: number;
  readonly span?: number;
}

export interface MinimapInput {
  readonly map: Size;
  readonly size: Size;
  readonly terrain: Uint8Array;
  readonly fog: Uint8Array;
  readonly entities: readonly MinimapEntity[];
  readonly viewerOwner: number;
  readonly ownerColors: readonly Rgb[];
  readonly viewport?: readonly Point[];
}

const TERRAIN_COLORS: readonly Rgb[] = [
  [214, 183, 118],
  [110, 96, 86],
  [232, 120, 40],
];
const FALLBACK_COLOR: Rgb = [255, 255, 255];
const BLACK: Rgb = [0, 0, 0];
const OPAQUE = 255;

const clamp = (v: number, max: number): number => Math.min(Math.max(v, 0), max - 1);

export function cellToPixel(cell: number, mapExtent: number, minimapExtent: number): number {
  const scaled = (cell * minimapExtent) / mapExtent;
  return clamp(mapExtent < minimapExtent ? Math.ceil(scaled) : Math.floor(scaled), minimapExtent);
}

export function pixelToCell(pixel: number, minimapExtent: number, mapExtent: number): number {
  const scaled = (pixel * mapExtent) / minimapExtent;
  return clamp(mapExtent > minimapExtent ? Math.ceil(scaled) : Math.floor(scaled), mapExtent);
}

export function worldToMinimap(world: Point, map: Size, minimap: Size): Point {
  return {
    x: cellToPixel(world.x, map.width, minimap.width),
    y: cellToPixel(world.y, map.height, minimap.height),
  };
}

export function minimapToWorld(pixel: Point, map: Size, minimap: Size): Point {
  return {
    x: pixelToCell(pixel.x, minimap.width, map.width),
    y: pixelToCell(pixel.y, minimap.height, map.height),
  };
}

export function cameraViewportCorners(view: Rect, map: Size, minimap: Size): readonly Point[] {
  const topLeft = worldToMinimap(view, map, minimap);
  const bottomRight = worldToMinimap(
    { x: view.x + view.width - 1, y: view.y + view.height - 1 },
    map,
    minimap,
  );
  return [
    topLeft,
    { x: bottomRight.x, y: topLeft.y },
    bottomRight,
    { x: topLeft.x, y: bottomRight.y },
  ];
}

const cellIndex = (cell: Point, map: Size): number =>
  clamp(cell.y, map.height) * map.width + clamp(cell.x, map.width);

const entityCell = (entity: MinimapEntity): Point => ({ x: entity.cellX, y: entity.cellY });

function putPixel(out: Uint8ClampedArray, offset: number, color: Rgb, shade: number): void {
  out[offset] = color[0] >> shade;
  out[offset + 1] = color[1] >> shade;
  out[offset + 2] = color[2] >> shade;
  out[offset + 3] = OPAQUE;
}

function paintCell(
  input: MinimapInput,
  index: number,
  out: Uint8ClampedArray,
  offset: number,
): void {
  const fog = input.fog[index] ?? HIDDEN;
  const base = TERRAIN_COLORS[input.terrain[index] ?? 0] ?? FALLBACK_COLOR;
  if (fog === HIDDEN) putPixel(out, offset, BLACK, 0);
  else putPixel(out, offset, base, fog === VISIBLE ? 0 : 1);
}

const ownerColor = (colors: readonly (Rgb | undefined)[], owner: number): Rgb | undefined =>
  colors[owner];

function isDrawn(input: MinimapInput, entity: MinimapEntity): boolean {
  if (entity.owner === input.viewerOwner) return true;
  return input.fog[cellIndex(entityCell(entity), input.map)] === VISIBLE;
}

function columnCells(input: MinimapInput): Int32Array {
  const { width } = input.size;
  const cells = new Int32Array(width);
  for (let x = 0; x < width; x++) cells[x] = pixelToCell(x, width, input.map.width);
  return cells;
}

function drawTerrain(input: MinimapInput, out: Uint8ClampedArray): void {
  const { width, height } = input.size;
  const columns = columnCells(input);
  for (let y = 0; y < height; y++) {
    const rowStart = pixelToCell(y, height, input.map.height) * input.map.width;
    for (let x = 0; x < width; x++) {
      paintCell(input, rowStart + (columns[x] ?? 0), out, (y * width + x) * 4);
    }
  }
}

function putMarker(
  input: MinimapInput,
  out: Uint8ClampedArray,
  entity: MinimapEntity,
  color: Rgb,
): void {
  const span = entity.span ?? 1;
  const centre = worldToMinimap(entityCell(entity), input.map, input.size);
  const first = Math.floor((span - 1) / 2);
  const { width, height } = input.size;
  for (let dy = 0; dy < span; dy++) {
    for (let dx = 0; dx < span; dx++) {
      const x = centre.x - first + dx;
      const y = centre.y - first + dy;
      if (x >= 0 && y >= 0 && x < width && y < height) putPixel(out, (y * width + x) * 4, color, 0);
    }
  }
}

function drawEntities(input: MinimapInput, out: Uint8ClampedArray): void {
  for (const entity of input.entities) {
    const color = ownerColor(input.ownerColors, entity.owner);
    if (color === undefined || !isDrawn(input, entity)) continue;
    putMarker(input, out, entity, color);
  }
}

function viewportPixels(input: MinimapInput): readonly Point[] {
  return (input.viewport ?? []).map((corner) => worldToMinimap(corner, input.map, input.size));
}

export function renderMinimap(input: MinimapInput): Uint8ClampedArray {
  const out = new Uint8ClampedArray(input.size.width * input.size.height * 4);
  drawTerrain(input, out);
  drawEntities(input, out);
  drawOutline(out, input.size, viewportPixels(input));
  return out;
}
