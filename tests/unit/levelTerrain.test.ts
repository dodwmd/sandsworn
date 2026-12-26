import { describe, expect, it } from "vitest";
import { levelTerrain } from "../../src/game/levelTerrain";

describe("levelTerrain", () => {
  it("maps tiles row-major to sim terrain codes on a non-square map", () => {
    const result = levelTerrain({
      width: 3,
      height: 2,
      tiles: ["sand", "rock", "glint", "glint", "rock", "sand"],
    });
    expect(result.width).toBe(3);
    expect(result.height).toBe(2);
    expect([...result.terrain]).toEqual([0, 1, 2, 2, 1, 0]);
  });

  it("starts with no slabs", () => {
    const result = levelTerrain({
      width: 2,
      height: 3,
      tiles: Array.from({ length: 6 }, () => "sand"),
    });
    expect([...result.slab]).toEqual([0, 0, 0, 0, 0, 0]);
  });

  it("rejects a generated map that has no tiles to draw", () => {
    expect(() => levelTerrain({ width: 4, height: 4, generator: "ridges", seed: 3 })).toThrow(
      /explicit tiles/,
    );
  });
});
