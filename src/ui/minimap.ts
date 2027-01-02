import { HIDDEN, VISIBLE } from "../shared/fogState";
import type { Size } from "../shared/size";
import { drawOutline } from "./minimapOutline";

export interface Point {
  readonly x: number;
  readonly y: number;
}

type Rgb = readonly [number, number, number];

interface MinimapEntity {
  readonly cellX: number;
  readonly cellY: number;
  readonly owner: number;
  readonly spanW: number;
  readonly spanH: number;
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
  readonly pings?: readonly Point[];
}

const TERRAIN_COLORS: readonly Rgb[] = [
  [214, 183, 118],
  [110, 96, 86],
  [232, 120, 40],
];
const FALLBACK_COLOR: Rgb = [255, 255, 255];
const BLACK: Rgb = [0, 0, 0];
const OPAQUE = 255;
const PING_CROSS = [
  [0, 0],
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
] as const;
const PING_COLOR: Rgb = [255, 40, 40];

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
  const { spanW, spanH } = entity;
  const { x: left, y: top } = worldToMinimap(entityCell(entity), input.map, input.size);
  const { width, height } = input.size;
  for (let y = Math.max(top, 0); y < Math.min(top + spanH, height); y++) {
    for (let x = Math.max(left, 0); x < Math.min(left + spanW, width); x++) {
      putPixel(out, (y * width + x) * 4, color, 0);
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

function drawPings(input: MinimapInput, out: Uint8ClampedArray): void {
  const { width, height } = input.size;
  for (const ping of input.pings ?? []) {
    const { x, y } = worldToMinimap(ping, input.map, input.size);
    for (const [dx, dy] of PING_CROSS) {
      const px = x + dx;
      const py = y + dy;
      if (px >= 0 && px < width && py >= 0 && py < height) {
        putPixel(out, (py * width + px) * 4, PING_COLOR, 0);
      }
    }
  }
}

export function renderMinimap(input: MinimapInput): Uint8ClampedArray {
  const out = new Uint8ClampedArray(input.size.width * input.size.height * 4);
  drawTerrain(input, out);
  drawEntities(input, out);
  drawPings(input, out);
  drawOutline(out, input.size, viewportPixels(input));
  return out;
}
