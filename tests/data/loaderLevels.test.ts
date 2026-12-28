import { describe, expect, it } from "vitest";
import { loadGameData } from "../../src/data/loader";
import { patch, tiles, validData, type RawData } from "./loaderFixtures";
import { expectProblem, patchLevelMap, problemsFor } from "./loaderHelpers";

describe("levels", () => {
  it("rejects generator maps as not supported yet", () => {
    expectProblem((d) => {
      patchLevelMap(d, { width: 4, height: 3, generator: "noise", seed: 9 });
    }, "levels[0].map: generator maps are not supported yet");
  });

  it("rejects a level without glint fields", () => {
    expect(
      problemsFor((d) => {
        patch(d.levels, 0, { glintFields: [] });
      }),
    ).toEqual(["levels[0] 'dunes': the level has no glint field"]);
  });

  it("rejects glint fields with no glint tile in range", () => {
    expectProblem((d) => {
      patchLevelMap(d, {
        width: 4,
        height: 3,
        tiles: tiles.map((t) => (t === "glint" ? "sand" : t)),
      });
    }, "levels[0].glintFields[0]: no glint tile within radius 1 of (3,2)");
  });

  describe("per-field glint checks", () => {
    const fieldsAt = (fields: object[]) => (d: RawData) => {
      patch(d.levels, 0, { glintFields: fields });
    };

    it("rejects a second field that has no glint tile, naming its index", () => {
      expect(
        problemsFor(
          fieldsAt([
            { x: 3, y: 2, radius: 1, amount: 4000 },
            { x: 0, y: 0, radius: 1, amount: 1 },
          ]),
        ),
      ).toEqual([
        "levels[0].glintFields[1]: no glint tile within radius 1 of (0,0)",
        "levels[0].glintFields[1]: (0,0) is on rock",
      ]);
    });

    it("rejects a field centre on rock even with glint in range", () => {
      expect(
        problemsFor((d) => {
          patchLevelMap(d, {
            width: 4,
            height: 3,
            tiles: tiles.map((t, i) => (i === 11 ? "rock" : t)),
          });
          patch(d.levels, 0, { playerStart: { x: 0, y: 0 } });
        }),
      ).toEqual(["levels[0].glintFields[0]: (3,2) is on rock"]);
    });

    it("accepts a field centre on sand with glint in range", () => {
      expect(problemsFor(fieldsAt([{ x: 2, y: 1, radius: 1, amount: 3 }]))).toEqual([]);
    });

    it("rejects an amount below the glint tile count of the field", () => {
      expect(problemsFor(fieldsAt([{ x: 3, y: 2, radius: 1, amount: 2 }]))).toEqual([
        "levels[0].glintFields[0]: amount 2 is below its 3 glint tiles",
      ]);
    });

    it("accepts an amount equal to the glint tile count", () => {
      expect(problemsFor(fieldsAt([{ x: 3, y: 2, radius: 1, amount: 3 }]))).toEqual([]);
    });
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

  it.each([
    [{ x: 4, y: 1 }, "(4,1)"],
    [{ x: 0, y: 3 }, "(0,3)"],
  ])("reports only the out-of-map player start %j", (playerStart, label) => {
    expect(
      problemsFor((d) => {
        patch(d.levels, 0, { playerStart });
      }),
    ).toEqual([`levels[0] 'dunes': player start ${label} is outside the map`]);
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

  it.each([
    [
      "enemy.start",
      { enemy: { faction: "ember", start: { x: 99, y: 99 }, buildOrder: [], waves: [] } },
    ],
    [
      "glintFields[1]",
      {
        glintFields: [
          { x: 3, y: 2, radius: 1, amount: 4000 },
          { x: 99, y: 99, radius: 1, amount: 1 },
        ],
      },
    ],
    [
      "wyrms.spawn[1]",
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
    ],
  ])("reports an out-of-map point at %s", (path, changes) => {
    expect(
      problemsFor((d) => {
        patch(d.levels, 0, changes);
      }),
    ).toEqual([`levels[0].${path}: (99,99) is outside the map`]);
  });
});

describe("starting slabs", () => {
  it("accepts a slab on rock", () => {
    const data = validData();
    patch(data.levels, 0, { startingSlabs: [{ x: 0, y: 0, w: 1, h: 2 }] });
    expect(() => loadGameData(data)).not.toThrow();
  });

  it("rejects a slab that covers sand", () => {
    expect(
      problemsFor((d) => {
        patch(d.levels, 0, { startingSlabs: [{ x: 0, y: 0, w: 3, h: 1 }] });
      }),
    ).toEqual(["levels[0].startingSlabs[0]: slab at (0,0) 3x1 covers non-rock tile (2,0)"]);
  });

  it("rejects a slab that leaves the map", () => {
    expect(
      problemsFor((d) => {
        patch(d.levels, 0, { startingSlabs: [{ x: 3, y: 2, w: 2, h: 1 }] });
      }),
    ).toEqual(["levels[0].startingSlabs[0]: slab at (3,2) 2x1 is outside the map"]);
  });

  it("rejects a slab that leaves only through the bottom edge", () => {
    expect(
      problemsFor((d) => {
        patch(d.levels, 0, { startingSlabs: [{ x: 0, y: 2, w: 1, h: 2 }] });
      }),
    ).toEqual(["levels[0].startingSlabs[0]: slab at (0,2) 1x2 is outside the map"]);
  });

  it("reports each bad slab by index", () => {
    expect(
      problemsFor((d) => {
        patch(d.levels, 0, {
          startingSlabs: [
            { x: 0, y: 0, w: 1, h: 1 },
            { x: 2, y: 0, w: 1, h: 1 },
          ],
        });
      }),
    ).toEqual(["levels[0].startingSlabs[1]: slab at (2,0) 1x1 covers non-rock tile (2,0)"]);
  });
});

describe("wyrm spawn checks", () => {
  const withWyrms = (count: number, spawn: { x: number; y: number }[]) => (d: RawData) => {
    patch(d.levels, 0, { wyrms: { count, spawn, params: { warningRange: 12000 } } });
  };
  const sand = { x: 2, y: 1 };
  const otherSand = { x: 1, y: 1 };

  it("accepts a count equal to the number of distinct spawn points", () => {
    expect(problemsFor(withWyrms(2, [sand, otherSand]))).toEqual([]);
  });

  it("accepts no wyrms and no spawn points", () => {
    expect(problemsFor(withWyrms(0, []))).toEqual([]);
  });

  it("rejects a count above the number of spawn points", () => {
    expect(problemsFor(withWyrms(3, [sand, otherSand]))).toEqual([
      "levels[0].wyrms: count 3 exceeds 2 spawn points",
    ]);
  });

  it("rejects a spawn point on rock", () => {
    expect(problemsFor(withWyrms(1, [sand, { x: 0, y: 1 }]))).toEqual([
      "levels[0].wyrms.spawn[1]: (0,1) is on rock",
    ]);
  });

  it("reads the tile at the point's own column and row", () => {
    const rockAtTopRight = (d: RawData): void => {
      patchLevelMap(d, { width: 4, height: 3, tiles: tiles.map((t, i) => (i === 3 ? "rock" : t)) });
      withWyrms(1, [sand, { x: 3, y: 0 }])(d);
    };
    expect(problemsFor(rockAtTopRight)).toEqual(["levels[0].wyrms.spawn[1]: (3,0) is on rock"]);
  });

  it("accepts a spawn point on glint, which wyrms can cross", () => {
    expect(problemsFor(withWyrms(2, [sand, { x: 3, y: 1 }]))).toEqual([]);
  });

  it("rejects a repeat of the first spawn point and names spawn[0]", () => {
    expect(problemsFor(withWyrms(1, [sand, { ...sand }]))).toEqual([
      "levels[0].wyrms.spawn[1]: (2,1) repeats spawn[0]",
    ]);
  });

  it.each([
    ["x", { x: 4, y: 0 }],
    ["y", { x: 1, y: 3 }],
  ])("reports only the map bound for a spawn point past the %s edge", (_axis, point) => {
    expect(problemsFor(withWyrms(1, [sand, point]))).toEqual([
      `levels[0].wyrms.spawn[1]: (${String(point.x)},${String(point.y)}) is outside the map`,
    ]);
  });

  it("accepts two sand points that share a column", () => {
    expect(problemsFor(withWyrms(2, [sand, { x: 2, y: 0 }]))).toEqual([]);
  });

  it("rejects a repeated spawn point and names the first one", () => {
    expect(problemsFor(withWyrms(1, [otherSand, sand, { ...sand }]))).toEqual([
      "levels[0].wyrms.spawn[2]: (2,1) repeats spawn[1]",
    ]);
  });
});
