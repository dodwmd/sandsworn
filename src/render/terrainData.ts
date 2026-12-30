import { GLINT_CODE, UNKNOWN_GLINT } from "../shared/terrainCodes";

export type Rgba = readonly [number, number, number, number];

export const VERTICES_PER_TILE = 4;
export const INDICES_PER_TILE = 6;
const POSITION_SIZE = 3;
const COLOR_SIZE = 4;

const SAND_COLOR: Rgba = [0.875, 0.75, 0.5, 1];
const ROCK_COLOR: Rgba = [0.375, 0.34375, 0.3125, 1];
const GLINT_COLOR: Rgba = [0.875, 0.5, 0.125, 1];
export const SLAB_COLOR: Rgba = [0.625, 0.65625, 0.6875, 1];

// Order follows the sim terrain codes: sand 0, rock 1, glint 2.
export const TERRAIN_COLORS: readonly Rgba[] = [SAND_COLOR, ROCK_COLOR, GLINT_COLOR];

export interface TerrainGeometry {
  readonly width: number;
  readonly height: number;
  readonly positions: Float32Array;
  readonly indices: Uint32Array;
  readonly colors: Float32Array;
}

interface MutableBuffers {
  readonly positions: Float32Array;
  readonly indices: Uint32Array;
}

function assertSizes(width: number, height: number, terrain: Uint8Array, slab: Uint8Array): void {
  const tiles = width * height;
  if (terrain.length !== tiles || slab.length !== tiles) {
    throw new RangeError(`terrain and slab must hold ${String(tiles)} tiles`);
  }
}

export interface GlintShade {
  readonly amounts: Int32Array;
  readonly full: Int32Array;
}

const MIN_GLINT_SHARE = 0.3;

function glintShare(amount: number, full: number | undefined): number {
  if (amount === UNKNOWN_GLINT || full === undefined || amount >= full) return 1;
  return MIN_GLINT_SHARE + ((1 - MIN_GLINT_SHARE) * amount) / full;
}

function writeColor(out: Float32Array, tile: number, color: Rgba): void {
  for (let v = 0; v < VERTICES_PER_TILE; v++) {
    out.set(color, (tile * VERTICES_PER_TILE + v) * COLOR_SIZE);
  }
}

function writeGlint(out: Float32Array, tile: number, share: number): void {
  for (let v = 0; v < VERTICES_PER_TILE; v++) {
    const offset = (tile * VERTICES_PER_TILE + v) * COLOR_SIZE;
    for (let channel = 0; channel < COLOR_SIZE; channel++) {
      const from = SAND_COLOR[channel];
      out[offset + channel] = from + (GLINT_COLOR[channel] - from) * share;
    }
  }
}

function writeTile(out: Float32Array, tile: number, codes: TileCodes, shade?: GlintShade): void {
  const { terrain, slab } = codes;
  const slabCode = slab[tile];
  const code = terrain[tile];
  if (slabCode > 1) throw new RangeError(`unknown slab code ${String(slabCode)}`);
  if (code >= TERRAIN_COLORS.length) throw new RangeError(`unknown terrain code ${String(code)}`);
  if (slabCode === 1) writeColor(out, tile, SLAB_COLOR);
  else if (code !== GLINT_CODE || shade === undefined) writeColor(out, tile, TERRAIN_COLORS[code]);
  else if (shade.amounts[tile] === 0) writeColor(out, tile, SAND_COLOR);
  else writeGlint(out, tile, glintShare(shade.amounts[tile], shade.full[tile]));
}

interface TileCodes {
  readonly terrain: Uint8Array;
  readonly slab: Uint8Array;
}

export function fillTerrainColors(
  out: Float32Array,
  terrain: Uint8Array,
  slab: Uint8Array,
  shade?: GlintShade,
): void {
  if (slab.length !== terrain.length) {
    throw new RangeError("terrain and slab must be the same length");
  }
  if (out.length !== terrain.length * VERTICES_PER_TILE * COLOR_SIZE) {
    throw new RangeError("the colour buffer does not match the tile count");
  }
  const codes = { terrain, slab };
  for (let tile = 0; tile < terrain.length; tile++) writeTile(out, tile, codes, shade);
}

export function buildTerrainColors(
  terrain: Uint8Array,
  slab: Uint8Array,
  shade?: GlintShade,
): Float32Array {
  const colors = new Float32Array(terrain.length * VERTICES_PER_TILE * COLOR_SIZE);
  fillTerrainColors(colors, terrain, slab, shade);
  return colors;
}

function writeTileQuad(geometry: MutableBuffers, tile: number, x: number, z: number): void {
  const first = tile * VERTICES_PER_TILE;
  geometry.positions.set(
    [x, 0, z, x + 1, 0, z, x, 0, z + 1, x + 1, 0, z + 1],
    first * POSITION_SIZE,
  );
  geometry.indices.set(
    [first, first + 1, first + 2, first + 1, first + 3, first + 2],
    tile * INDICES_PER_TILE,
  );
}

export function buildTerrainGeometry(
  width: number,
  height: number,
  terrain: Uint8Array,
  slab: Uint8Array,
): TerrainGeometry {
  assertSizes(width, height, terrain, slab);
  const tiles = width * height;
  const positions = new Float32Array(tiles * VERTICES_PER_TILE * POSITION_SIZE);
  const indices = new Uint32Array(tiles * INDICES_PER_TILE);
  for (let tile = 0; tile < tiles; tile++) {
    writeTileQuad({ positions, indices }, tile, tile % width, Math.floor(tile / width));
  }
  return { width, height, positions, indices, colors: buildTerrainColors(terrain, slab) };
}
