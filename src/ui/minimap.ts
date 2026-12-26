export interface Size {
  readonly width: number;
  readonly height: number;
}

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
}

export interface MinimapInput {
  readonly map: Size;
  readonly size: Size;
  readonly terrain: Uint8Array;
  readonly fog: Uint8Array;
  readonly entities: readonly MinimapEntity[];
  readonly viewerOwner: number;
  readonly ownerColors: readonly Rgb[];
}

const FOG_HIDDEN = 0;
const FOG_VISIBLE = 2;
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
  const fog = input.fog[index] ?? FOG_HIDDEN;
  const base = TERRAIN_COLORS[input.terrain[index] ?? 0] ?? FALLBACK_COLOR;
  if (fog === FOG_HIDDEN) putPixel(out, offset, BLACK, 0);
  else putPixel(out, offset, base, fog === FOG_VISIBLE ? 0 : 1);
}

const ownerColor = (colors: readonly (Rgb | undefined)[], owner: number): Rgb | undefined =>
  colors[owner];

function isDrawn(input: MinimapInput, entity: MinimapEntity): boolean {
  if (entity.owner === input.viewerOwner) return true;
  return input.fog[cellIndex(entityCell(entity), input.map)] === FOG_VISIBLE;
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

function drawEntities(input: MinimapInput, out: Uint8ClampedArray): void {
  for (const entity of input.entities) {
    const color = ownerColor(input.ownerColors, entity.owner);
    if (color === undefined || !isDrawn(input, entity)) continue;
    const px = worldToMinimap(entityCell(entity), input.map, input.size);
    putPixel(out, (px.y * input.size.width + px.x) * 4, color, 0);
  }
}

export function renderMinimap(input: MinimapInput): Uint8ClampedArray {
  const out = new Uint8ClampedArray(input.size.width * input.size.height * 4);
  drawTerrain(input, out);
  drawEntities(input, out);
  return out;
}
