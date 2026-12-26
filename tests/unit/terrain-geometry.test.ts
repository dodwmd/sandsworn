import { describe, expect, it } from "vitest";
import { Grid } from "../../src/sim/terrain";
import {
  SLAB_COLOR,
  TERRAIN_COLORS,
  VERTICES_PER_TILE,
  INDICES_PER_TILE,
  buildTerrainColors,
  buildTerrainGeometry,
} from "../../src/render/terrainData";

const SAND = 0;
const ROCK = 1;
const GLINT = 2;

function colorOfTile(colors: Float32Array, tile: number): number[] {
  const start = tile * VERTICES_PER_TILE * 4;
  return Array.from(colors.slice(start, start + 4));
}

function vertex(positions: Float32Array, i: number): [number, number, number] {
  return [positions[i * 3] ?? NaN, positions[i * 3 + 1] ?? NaN, positions[i * 3 + 2] ?? NaN];
}

describe("terrain colours", () => {
  it("has four distinct opaque colours", () => {
    const all = [...TERRAIN_COLORS, SLAB_COLOR].map((c) => c.join(","));
    expect(new Set(all).size).toBe(4);
    for (const c of [...TERRAIN_COLORS, SLAB_COLOR]) expect(c[3]).toBe(1);
  });
});

describe("buildTerrainGeometry", () => {
  it("builds a single tile at the origin", () => {
    const g = buildTerrainGeometry(1, 1, new Uint8Array([SAND]), new Uint8Array([0]));
    expect(g.positions).toHaveLength(4 * 3);
    expect(g.indices).toHaveLength(6);
    expect(g.colors).toHaveLength(4 * 4);
    expect(Array.from(g.positions)).toEqual([0, 0, 0, 1, 0, 0, 0, 0, 1, 1, 0, 1]);
    expect(Array.from(g.indices)).toEqual([0, 1, 2, 1, 3, 2]);
  });

  it("builds 96x96 with matching counts and in-range indices", () => {
    const n = 96 * 96;
    const g = buildTerrainGeometry(96, 96, new Uint8Array(n), new Uint8Array(n));
    expect(g.positions).toHaveLength(n * VERTICES_PER_TILE * 3);
    expect(g.colors).toHaveLength(n * VERTICES_PER_TILE * 4);
    expect(g.indices).toHaveLength(n * INDICES_PER_TILE);
    expect(g.indices.reduce((a, b) => Math.max(a, b), 0)).toBe(n * VERTICES_PER_TILE - 1);
  });

  it("places tile (x, y) at world x and z on a non-square map", () => {
    const width = 5;
    const height = 3;
    const g = buildTerrainGeometry(
      width,
      height,
      new Uint8Array(width * height),
      new Uint8Array(width * height),
    );
    const tile = 1 * width + 3;
    expect(vertex(g.positions, tile * 4)).toEqual([3, 0, 1]);
    expect(vertex(g.positions, tile * 4 + 3)).toEqual([4, 0, 2]);
    const last = width * height - 1;
    expect(vertex(g.positions, last * 4 + 3)).toEqual([width, 0, height]);
  });

  it("winds every triangle to face up", () => {
    const g = buildTerrainGeometry(4, 2, new Uint8Array(8), new Uint8Array(8));
    for (let t = 0; t < g.indices.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => vertex(g.positions, g.indices[t + k]));
      const ux = b[0] - a[0];
      const uz = b[2] - a[2];
      const vx = c[0] - a[0];
      const vz = c[2] - a[2];
      expect(uz * vx - ux * vz).toBeLessThan(0);
    }
  });

  it("colours each tile by its terrain code", () => {
    const terrain = new Uint8Array([SAND, ROCK, GLINT, GLINT, SAND, ROCK]);
    const g = buildTerrainGeometry(3, 2, terrain, new Uint8Array(6));
    terrain.forEach((code, tile) => {
      expect(colorOfTile(g.colors, tile)).toEqual(Array.from(TERRAIN_COLORS[code] ?? []));
    });
    const sandRockGlint = [0, 1, 2].map((c) => TERRAIN_COLORS[c]?.join(","));
    expect(new Set(sandRockGlint).size).toBe(3);
  });

  it("gives all four vertices of a tile the same colour", () => {
    const g = buildTerrainGeometry(2, 1, new Uint8Array([ROCK, GLINT]), new Uint8Array(2));
    for (let v = 0; v < 8; v++) {
      const expected = TERRAIN_COLORS[v < 4 ? ROCK : GLINT] ?? [];
      expect(Array.from(g.colors.slice(v * 4, v * 4 + 4))).toEqual(Array.from(expected));
    }
  });

  it("overrides terrain colour where a slab is set, only there", () => {
    const terrain = new Uint8Array([ROCK, SAND, GLINT, SAND, ROCK, GLINT]);
    const slab = new Uint8Array([0, 1, 1, 0, 0, 1]);
    const g = buildTerrainGeometry(2, 3, terrain, slab);
    slab.forEach((s, tile) => {
      const expected = s === 1 ? SLAB_COLOR : TERRAIN_COLORS[terrain[tile]];
      expect(colorOfTile(g.colors, tile)).toEqual(Array.from(expected));
    });
  });

  it("rejects slab codes other than 0 and 1", () => {
    expect(() => buildTerrainGeometry(1, 1, new Uint8Array(1), new Uint8Array([2]))).toThrow(
      RangeError,
    );
  });

  it("rejects mismatched array sizes and unknown codes", () => {
    expect(() => buildTerrainGeometry(2, 3, new Uint8Array(5), new Uint8Array(6))).toThrow(
      RangeError,
    );
    expect(() => buildTerrainGeometry(2, 3, new Uint8Array(6), new Uint8Array(7))).toThrow(
      RangeError,
    );
    expect(() => buildTerrainGeometry(1, 1, new Uint8Array([3]), new Uint8Array(1))).toThrow(
      RangeError,
    );
    expect(() => buildTerrainGeometry(1, 1, new Uint8Array([9]), new Uint8Array(1))).toThrow(
      RangeError,
    );
  });
});

describe("buildTerrainColors", () => {
  it("rejects a slab array whose length differs from terrain", () => {
    expect(() => buildTerrainColors(new Uint8Array(4), new Uint8Array(3))).toThrow(RangeError);
    expect(() => buildTerrainColors(new Uint8Array(3), new Uint8Array(4))).toThrow(RangeError);
  });

  it("matches the colours in a built geometry after slabs change", () => {
    const terrain = new Uint8Array([SAND, ROCK, GLINT, SAND, ROCK, GLINT, SAND]);
    const before = new Uint8Array(7);
    const after = new Uint8Array([0, 0, 1, 0, 1, 0, 1]);
    const g = buildTerrainGeometry(7, 1, terrain, before);
    const updated = buildTerrainColors(terrain, after);
    expect(updated).toEqual(buildTerrainGeometry(7, 1, terrain, after).colors);
    expect(updated).not.toEqual(g.colors);
  });
});

describe("sim grid to colour mapping", () => {
  const SAND_RGBA = [0.875, 0.75, 0.5, 1];
  const ROCK_RGBA = [0.375, 0.34375, 0.3125, 1];
  const GLINT_RGBA = [0.875, 0.5, 0.125, 1];
  const SLAB_RGBA = [0.625, 0.65625, 0.6875, 1];

  it("colours tiles by the terrain kind and slab set on a sim grid", () => {
    const grid = new Grid(2, 2);
    grid.setTerrain(0, 0, "sand");
    grid.setTerrain(1, 0, "rock");
    grid.setTerrain(0, 1, "glint");
    grid.setTerrain(1, 1, "sand");
    grid.setSlab(1, 1, true);
    const g = buildTerrainGeometry(2, 2, grid.terrains, grid.slabs);
    expect(colorOfTile(g.colors, 0)).toEqual(SAND_RGBA);
    expect(colorOfTile(g.colors, 1)).toEqual(ROCK_RGBA);
    expect(colorOfTile(g.colors, 2)).toEqual(GLINT_RGBA);
    expect(colorOfTile(g.colors, 3)).toEqual(SLAB_RGBA);
  });
});
