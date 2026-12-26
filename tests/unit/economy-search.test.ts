import { describe, expect, it } from "vitest";
import { nearestGlint } from "../../src/sim/economySearch";
import { Grid } from "../../src/sim/terrain";

describe("nearestGlint on a non-square grid", () => {
  it.each([
    [24, 16],
    [16, 24],
  ])("reads cell coordinates on a %i by %i grid", (width, height) => {
    const grid = new Grid(width, height);
    grid.setGlint(width - 2, height - 3, 10);
    expect(nearestGlint(grid, { x: width - 1, y: height - 1 })).toEqual({
      x: width - 2,
      y: height - 3,
    });
  });
});
