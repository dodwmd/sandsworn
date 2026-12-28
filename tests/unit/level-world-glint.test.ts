import { describe, expect, it } from "vitest";
import type { LevelDef } from "../../src/data/schema";
import { createLevelWorld } from "../../src/sim/levelWorld";
import type { Grid } from "../../src/sim/terrain";
import { asymmetricLevel, asymmetricMap, data, shippedLevel } from "./support/levelWorldFixture";
import { withoutWyrms } from "./support/shippedData";

const HOUSES = ["tessarine", "meridian"];
const SIDE = asymmetricMap.width;

type Field = LevelDef["glintFields"][number];

function gridOf(level: LevelDef, seed = 9): Grid {
  return createLevelWorld(data, level, { seed, factions: HOUSES }).grid;
}

function fieldTotal(grid: Grid, field: Field): number {
  let total = 0;
  for (let dy = -field.radius; dy <= field.radius; dy++) {
    for (let dx = -field.radius; dx <= field.radius; dx++) {
      const [x, y] = [field.x + dx, field.y + dy];
      if (grid.inBounds(x, y)) total += grid.glint(x, y);
    }
  }
  return total;
}

function withGlintOn(cells: readonly number[], fields: Field[]): LevelDef {
  const { map } = asymmetricLevel;
  if (!("tiles" in map)) throw new Error("fixture map has no tiles");
  const marked = new Set(cells);
  const tiles = map.tiles.map((t, i) => (marked.has(i) ? ("glint" as const) : t));
  return { ...asymmetricLevel, map: { ...map, tiles }, glintFields: fields };
}

describe("createLevelWorld glint seeding on level-01", () => {
  const level = withoutWyrms(shippedLevel);
  const grid = gridOf(level);

  it.each(level.glintFields.map((field, index) => ({ field, index })))(
    "field $index holds its declared amount",
    ({ field }) => {
      expect(fieldTotal(grid, field)).toBe(field.amount);
    },
  );

  it("holds glint on exactly the glint-terrain tiles", () => {
    for (let y = 0; y < grid.height; y++) {
      for (let x = 0; x < grid.width; x++) {
        expect(grid.glint(x, y) > 0).toBe(grid.terrain(x, y) === "glint");
      }
    }
  });

  it("is the same for any seed", () => {
    expect(gridOf(level, 1).glints).toEqual(gridOf(level, 2).glints);
  });
});

describe("createLevelWorld glint seeding on a synthetic map", () => {
  const cells = [2 * SIDE + 9, 2 * SIDE + 10, 3 * SIDE + 9];

  it("splits an amount that does not divide evenly without losing a unit", () => {
    const field = { x: 9, y: 2, radius: 1, amount: 100 };
    const grid = gridOf(withGlintOn(cells, [field]));
    expect(cells.map((i) => grid.glints[i])).toEqual([34, 33, 33]);
  });

  it("leaves glint outside every field radius at zero", () => {
    const field = { x: 9, y: 2, radius: 0, amount: 100 };
    const grid = gridOf(withGlintOn(cells, [field]));
    expect(cells.map((i) => grid.glints[i])).toEqual([100, 0, 0]);
  });

  it("does not wrap a field at the east edge onto the next row", () => {
    const edge = [2 * SIDE + SIDE - 1, 3 * SIDE];
    const field = { x: SIDE - 1, y: 2, radius: 1, amount: 100 };
    const grid = gridOf(withGlintOn(edge, [field]));
    expect(edge.map((i) => grid.glints[i])).toEqual([100, 0]);
  });

  it("gives a tile claimed by an earlier field to that field only", () => {
    const fields = [
      { x: 9, y: 2, radius: 0, amount: 90 },
      { x: 10, y: 2, radius: 1, amount: 60 },
    ];
    const grid = gridOf(withGlintOn(cells, fields));
    expect(cells.map((i) => grid.glints[i])).toEqual([90, 30, 30]);
  });

  it("turns a tile an amount too small to reach into sand", () => {
    const field = { x: 9, y: 2, radius: 1, amount: 2 };
    const grid = gridOf(withGlintOn(cells, [field]));
    expect(cells.map((i) => grid.glints[i])).toEqual([1, 1, 0]);
    expect(grid.terrain(9, 3)).toBe("sand");
  });

  it("does not let a later field reclaim a tile an earlier field left empty", () => {
    const fields = [
      { x: 9, y: 2, radius: 1, amount: 2 },
      { x: 9, y: 2, radius: 1, amount: 60 },
    ];
    const grid = gridOf(withGlintOn(cells, fields));
    expect(cells.map((i) => grid.glints[i])).toEqual([1, 1, 0]);
  });
});
