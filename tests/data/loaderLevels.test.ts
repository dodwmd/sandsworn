import { describe, expect, it } from "vitest";
import { loadGameData } from "../../src/data/loader";
import { patch, tiles, validData, type Raw, type RawData } from "./loaderFixtures";
import { expectProblem, patchLevelMap, problemsFor } from "./loaderHelpers";

describe("levels", () => {
  it.each<[string, Raw, string]>([
    [
      "rejects generator maps as not supported yet",
      { width: 4, height: 3, generator: "noise", seed: 9 },
      "levels[0].map: generator maps are not supported yet",
    ],
    [
      "rejects glint fields with no glint tile in range",
      {
        width: 4,
        height: 3,
        tiles: tiles.map((t) => (t === "glint" ? "sand" : t)),
      },
      "levels[0].glintFields[0]: no glint tile within radius 1 of (3,2)",
    ],
  ])("%s", (_name, map, message) => {
    expectProblem((d) => {
      patchLevelMap(d, map);
    }, message);
  });

  describe("glint radius", () => {
    const lonelyGlint = Array.from({ length: 25 }, (_, i) => (i === 12 ? "glint" : "sand"));
    const withField = (x: number, y: number): RawData => {
      const data = validData();
      patchLevelMap(data, { width: 5, height: 5, tiles: ["rock", ...lonelyGlint.slice(1)] });
      patch(data.levels, 0, {
        enemy: { faction: "ember", start: { x: 4, y: 4 }, buildOrder: [], waves: [] },
        wyrms: { count: 0, spawn: [], params: { warningRange: 12000 } },
        glintFields: [{ x, y, radius: 1, amount: 1 }],
      });
      return data;
    };

    it.each([
      [3, 2],
      [2, 3],
      [3, 3],
      [1, 1],
    ])("accepts a glint tile exactly radius away from (%i,%i)", (x, y) => {
      expect(() => loadGameData(withField(x, y))).not.toThrow();
    });

    it.each([
      [4, 2],
      [2, 4],
      [0, 2],
      [2, 0],
    ])("rejects a glint tile radius+1 away from (%i,%i)", (x, y) => {
      expect(() => loadGameData(withField(x, y))).toThrow("no glint tile within radius 1");
    });
  });

  describe("glint tile indexing on a non-square map", () => {
    const wide = (x: number, y: number): RawData => {
      const data = validData();
      const glintAt = 1 * 6 + 4;
      const terrain = (i: number): string => (i === glintAt ? "glint" : "sand");
      patchLevelMap(data, {
        width: 6,
        height: 3,
        tiles: Array.from({ length: 18 }, (_, i) => (i === 0 ? "rock" : terrain(i))),
      });
      patch(data.levels, 0, {
        enemy: { faction: "ember", start: { x: 5, y: 2 }, buildOrder: [], waves: [] },
        wyrms: { count: 0, spawn: [], params: { warningRange: 12000 } },
        glintFields: [{ x, y, radius: 1, amount: 1 }],
      });
      return data;
    };

    it("finds a glint at (4,1)", () => {
      expect(() => loadGameData(wide(4, 1))).not.toThrow();
    });

    it("does not find it from a field one tile too far", () => {
      expect(() => loadGameData(wide(2, 1))).toThrow("no glint tile within radius 1");
    });
  });

  it("rejects a player start that is not on rock", () => {
    expectProblem((d) => {
      patch(d.levels, 0, { playerStart: { x: 2, y: 0 } });
    }, "levels[0] 'dunes': player start (2,0) is not rock");
  });

  it("accepts a player start on the last row and column", () => {
    const data = validData();
    patchLevelMap(data, {
      width: 4,
      height: 3,
      tiles: tiles.map((t, i) => (i === 11 ? "rock" : t)),
    });
    patch(data.levels, 0, {
      playerStart: { x: 3, y: 2 },
      glintFields: [{ x: 2, y: 1, radius: 1, amount: 4000 }],
    });
    expect(() => loadGameData(data)).not.toThrow();
  });

  it.each<[string, Raw, string]>([
    [
      "reports an out-of-map point at enemy.start",
      { enemy: { faction: "ember", start: { x: 99, y: 99 }, buildOrder: [], waves: [] } },
      "levels[0].enemy.start: (99,99) is outside the map",
    ],
    [
      "reports an out-of-map point at glintFields[1]",
      {
        glintFields: [
          { x: 3, y: 2, radius: 1, amount: 4000 },
          { x: 99, y: 99, radius: 1, amount: 1 },
        ],
      },
      "levels[0].glintFields[1]: (99,99) is outside the map",
    ],
    [
      "reports an out-of-map point at wyrms.spawn[1]",
      {
        wyrms: {
          count: 1,
          spawn: [
            { x: 1, y: 1 },
            { x: 99, y: 99 },
          ],
          params: { warningRange: 12000 },
        },
      },
      "levels[0].wyrms.spawn[1]: (99,99) is outside the map",
    ],
    [
      "rejects a level without glint fields",
      { glintFields: [] },
      "levels[0] 'dunes': the level has no glint field",
    ],
    [
      'reports only the out-of-map player start {"x":4,"y":1}',
      { playerStart: { x: 4, y: 1 } },
      "levels[0] 'dunes': player start (4,1) is outside the map",
    ],
    [
      'reports only the out-of-map player start {"x":0,"y":3}',
      { playerStart: { x: 0, y: 3 } },
      "levels[0] 'dunes': player start (0,3) is outside the map",
    ],
  ])("%s", (_name, changes, message) => {
    expect(
      problemsFor((d) => {
        patch(d.levels, 0, changes);
      }),
    ).toEqual([message]);
  });
});

describe("starting slabs", () => {
  it("accepts a slab on rock", () => {
    const data = validData();
    patch(data.levels, 0, { startingSlabs: [{ x: 0, y: 0, w: 1, h: 2 }] });
    expect(() => loadGameData(data)).not.toThrow();
  });

  it.each<[string, Raw[], string]>([
    [
      "rejects a slab that covers sand",
      [{ x: 0, y: 0, w: 3, h: 1 }],
      "levels[0].startingSlabs[0]: slab at (0,0) 3x1 covers non-rock tile (2,0)",
    ],
    [
      "rejects a slab that leaves the map",
      [{ x: 3, y: 2, w: 2, h: 1 }],
      "levels[0].startingSlabs[0]: slab at (3,2) 2x1 is outside the map",
    ],
    [
      "rejects a slab that leaves only through the bottom edge",
      [{ x: 0, y: 2, w: 1, h: 2 }],
      "levels[0].startingSlabs[0]: slab at (0,2) 1x2 is outside the map",
    ],
    [
      "reports each bad slab by index",
      [
        { x: 0, y: 0, w: 1, h: 1 },
        { x: 2, y: 0, w: 1, h: 1 },
      ],
      "levels[0].startingSlabs[1]: slab at (2,0) 1x1 covers non-rock tile (2,0)",
    ],
  ])("%s", (_name, startingSlabs, message) => {
    expect(
      problemsFor((d) => {
        patch(d.levels, 0, { startingSlabs });
      }),
    ).toEqual([message]);
  });
});

interface Point {
  x: number;
  y: number;
}

describe("wyrm spawn checks", () => {
  const withWyrms = (count: number, spawn: Point[]) => (d: RawData) => {
    patch(d.levels, 0, { wyrms: { count, spawn, params: { warningRange: 12000 } } });
  };
  const sand = { x: 2, y: 1 };
  const otherSand = { x: 1, y: 1 };

  it.each<[string, number, Point[]]>([
    ["accepts a count equal to the number of distinct spawn points", 2, [sand, otherSand]],
    ["accepts no wyrms and no spawn points", 0, []],
    ["accepts a spawn point on glint, which wyrms can cross", 2, [sand, { x: 3, y: 1 }]],
    ["accepts two sand points that share a column", 2, [sand, { x: 2, y: 0 }]],
  ])("%s", (_name, count, spawn) => {
    expect(problemsFor(withWyrms(count, spawn))).toEqual([]);
  });

  it.each<[string, number, Point[], string]>([
    [
      "rejects a count above the number of spawn points",
      3,
      [sand, otherSand],
      "levels[0].wyrms: count 3 exceeds 2 spawn points",
    ],
    [
      "rejects a spawn point on rock",
      1,
      [sand, { x: 0, y: 1 }],
      "levels[0].wyrms.spawn[1]: (0,1) is on rock",
    ],
    [
      "rejects a repeat of the first spawn point and names spawn[0]",
      1,
      [sand, { ...sand }],
      "levels[0].wyrms.spawn[1]: (2,1) repeats spawn[0]",
    ],
    [
      "rejects a repeated spawn point and names the first one",
      1,
      [otherSand, sand, { ...sand }],
      "levels[0].wyrms.spawn[2]: (2,1) repeats spawn[1]",
    ],
  ])("%s", (_name, count, spawn, message) => {
    expect(problemsFor(withWyrms(count, spawn))).toEqual([message]);
  });

  it("reads the tile at the point's own column and row", () => {
    const rockAtTopRight = (d: RawData): void => {
      patchLevelMap(d, { width: 4, height: 3, tiles: tiles.map((t, i) => (i === 3 ? "rock" : t)) });
      withWyrms(1, [sand, { x: 3, y: 0 }])(d);
    };
    expect(problemsFor(rockAtTopRight)).toEqual(["levels[0].wyrms.spawn[1]: (3,0) is on rock"]);
  });

  it.each([
    ["x", { x: 4, y: 0 }],
    ["y", { x: 1, y: 3 }],
  ])("reports only the map bound for a spawn point past the %s edge", (_axis, point) => {
    expect(problemsFor(withWyrms(1, [sand, point]))).toEqual([
      `levels[0].wyrms.spawn[1]: (${String(point.x)},${String(point.y)}) is outside the map`,
    ]);
  });
});
