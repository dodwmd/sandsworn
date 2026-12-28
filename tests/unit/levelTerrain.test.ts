import { describe, expect, it } from "vitest";
import { levelTerrain } from "../../src/game/levelTerrain";
import { loadGameData } from "../../src/data/loader";
import { rawGameContent } from "../../src/data/content";

const noSlabs: never[] = [];

describe("levelTerrain", () => {
  it("maps tiles row-major to sim terrain codes on a non-square map", () => {
    const result = levelTerrain({
      map: { width: 3, height: 2, tiles: ["sand", "rock", "glint", "glint", "rock", "sand"] },
      startingSlabs: noSlabs,
    });
    expect(result.width).toBe(3);
    expect(result.height).toBe(2);
    expect([...result.terrain]).toEqual([0, 1, 2, 2, 1, 0]);
  });

  it("has no slabs when the level lays none", () => {
    const result = levelTerrain({
      map: { width: 2, height: 3, tiles: Array.from({ length: 6 }, () => "sand") },
      startingSlabs: noSlabs,
    });
    expect([...result.slab]).toEqual([0, 0, 0, 0, 0, 0]);
  });

  it("rejects a generated map that has no tiles to draw", () => {
    expect(() =>
      levelTerrain({
        map: { width: 4, height: 4, generator: "ridges", seed: 3 },
        startingSlabs: noSlabs,
      }),
    ).toThrow(/explicit tiles/);
  });

  it("marks slab bytes under every starting slab rect and nowhere else", () => {
    const result = levelTerrain({
      map: { width: 5, height: 4, tiles: Array.from({ length: 20 }, () => "rock") },
      startingSlabs: [
        { x: 0, y: 0, w: 2, h: 1 },
        { x: 3, y: 1, w: 2, h: 3 },
      ],
    });
    expect([...result.slab]).toEqual([1, 1, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 1, 1, 0, 0, 0, 1, 1]);
  });

  it("draws every starting slab of level-01", () => {
    const level = loadGameData(rawGameContent).levels.get("level-01");
    if (!level) throw new Error("no level-01");
    const { slab } = levelTerrain(level);
    const expected = level.startingSlabs.reduce((sum, rect) => sum + rect.w * rect.h, 0);
    expect(slab.reduce((sum, flag) => sum + flag, 0)).toBe(expected);
  });
});
