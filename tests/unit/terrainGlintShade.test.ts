import { describe, expect, it } from "vitest";
import {
  buildTerrainColors,
  fillTerrainColors,
  SLAB_COLOR,
  TERRAIN_COLORS,
  VERTICES_PER_TILE,
  type GlintShade,
} from "../../src/render/terrainData";

const SAND = 0;
const ROCK = 1;
const GLINT = 2;
const FULL = 100;
const fullOf = (tiles: number): Int32Array => new Int32Array(tiles).fill(FULL);
const UNKNOWN = -1;
const COLOR_SIZE = 4;
const MIN_VISIBLE_DIFFERENCE = 0.05;

function colorOfTile(colors: Float32Array, tile: number): number[] {
  const start = tile * VERTICES_PER_TILE * COLOR_SIZE;
  return Array.from(colors.slice(start, start + COLOR_SIZE));
}

function shaded(amount: number, slab = 0): number[] {
  const shade: GlintShade = { amounts: Int32Array.of(amount), full: fullOf(1) };
  return colorOfTile(buildTerrainColors(Uint8Array.of(GLINT), Uint8Array.of(slab), shade), 0);
}

const sand = [...TERRAIN_COLORS[SAND]];
const glint = [...TERRAIN_COLORS[GLINT]];

describe("glint tiles shaded by what is left", () => {
  it("draws a full tile in the glint colour", () => {
    expect(shaded(FULL)).toEqual(glint);
  });

  it("draws a tile that is not mined yet, or not seen yet, in the glint colour", () => {
    expect(shaded(FULL * 3)).toEqual(glint);
    expect(shaded(UNKNOWN)).toEqual(glint);
  });

  it("draws an empty tile as plain sand", () => {
    expect(shaded(0)).toEqual(sand);
  });

  it("draws less glint closer to sand, strictly, down to the last unit", () => {
    const distance = (amount: number): number => Math.abs(shaded(amount)[1] - sand[1]);
    const steps = [FULL, 75, 50, 25, 1].map(distance);
    steps.forEach((value, i) => {
      if (i > 0) expect(value).toBeLessThan(steps[i - 1]);
    });
    expect(distance(1)).toBeGreaterThan(MIN_VISIBLE_DIFFERENCE);
  });

  it("keeps a slab over the tile in the slab colour whatever is left", () => {
    expect(shaded(10, 1)).toEqual([...SLAB_COLOR]);
  });

  it("leaves rock and sand alone", () => {
    const shade: GlintShade = { amounts: Int32Array.of(0, 0), full: fullOf(2) };
    const colors = buildTerrainColors(Uint8Array.of(ROCK, SAND), new Uint8Array(2), shade);
    expect(colorOfTile(colors, 0)).toEqual([...TERRAIN_COLORS[ROCK]]);
    expect(colorOfTile(colors, 1)).toEqual(sand);
  });

  it("draws the glint colour for every glint tile when no shading is given", () => {
    const colors = buildTerrainColors(Uint8Array.of(GLINT), Uint8Array.of(0));
    expect(colorOfTile(colors, 0)).toEqual(glint);
  });

  it("refills a buffer in place", () => {
    const out = new Float32Array(VERTICES_PER_TILE * COLOR_SIZE);
    const shade: GlintShade = { amounts: Int32Array.of(0), full: fullOf(1) };
    fillTerrainColors(out, Uint8Array.of(GLINT), Uint8Array.of(0), shade);
    expect(colorOfTile(out, 0)).toEqual(sand);
    fillTerrainColors(out, Uint8Array.of(GLINT), Uint8Array.of(0), {
      amounts: Int32Array.of(FULL),
      full: fullOf(1),
    });
    expect(colorOfTile(out, 0)).toEqual(glint);
  });

  it("refuses a buffer of the wrong size", () => {
    expect(() => {
      fillTerrainColors(new Float32Array(3), Uint8Array.of(GLINT), Uint8Array.of(0));
    }).toThrow(RangeError);
  });
});
