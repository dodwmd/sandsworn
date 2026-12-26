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

interface MinimapEntity extends Point {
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

const scaleIndex = (v: number, from: number, to: number): number =>
  clamp(Math.floor((v * to) / from), to);

export function worldToMinimap(world: Point, map: Size, minimap: Size): Point {
  return {
    x: scaleIndex(world.x, map.width, minimap.width),
    y: scaleIndex(world.y, map.height, minimap.height),
  };
}

export function minimapToWorld(pixel: Point, map: Size, minimap: Size): Point {
  return {
    x: scaleIndex(pixel.x, minimap.width, map.width),
    y: scaleIndex(pixel.y, minimap.height, map.height),
  };
}

export function cameraViewportCorners(view: Rect, map: Size, minimap: Size): readonly Point[] {
  const topLeft = worldToMinimap(view, map, minimap);
  const bottomRight = worldToMinimap(
    { x: view.x + view.width, y: view.y + view.height },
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

const dim = (c: Rgb): Rgb => [c[0] >> 1, c[1] >> 1, c[2] >> 1];

function cellColor(input: MinimapInput, cell: Point): Rgb {
  const index = cell.y * input.map.width + cell.x;
  const fog = input.fog[index] ?? FOG_HIDDEN;
  if (fog === FOG_HIDDEN) return BLACK;
  const base = TERRAIN_COLORS[input.terrain[index] ?? 0] ?? FALLBACK_COLOR;
  return fog === FOG_VISIBLE ? base : dim(base);
}

function putPixel(out: Uint8ClampedArray, offset: number, color: Rgb): void {
  out.set([color[0], color[1], color[2], OPAQUE], offset);
}

function isDrawn(input: MinimapInput, entity: MinimapEntity): boolean {
  if (entity.owner === input.viewerOwner) return true;
  const cell = worldToMinimap(entity, input.map, input.map);
  return input.fog[cell.y * input.map.width + cell.x] === FOG_VISIBLE;
}

function drawTerrain(input: MinimapInput, out: Uint8ClampedArray): void {
  const { width, height } = input.size;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const cell = minimapToWorld({ x, y }, input.map, input.size);
      putPixel(out, (y * width + x) * 4, cellColor(input, cell));
    }
  }
}

function drawEntities(input: MinimapInput, out: Uint8ClampedArray): void {
  for (const entity of input.entities) {
    const color = input.ownerColors.at(entity.owner);
    if (color === undefined || !isDrawn(input, entity)) continue;
    const px = worldToMinimap(entity, input.map, input.size);
    putPixel(out, (px.y * input.size.width + px.x) * 4, color);
  }
}

export function renderMinimap(input: MinimapInput): Uint8ClampedArray {
  const out = new Uint8ClampedArray(input.size.width * input.size.height * 4);
  drawTerrain(input, out);
  drawEntities(input, out);
  return out;
}
