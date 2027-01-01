import { describe, expect, it } from "vitest";
import { patch, tiles, type RawData } from "./loaderFixtures";
import { patchLevelMap, problemsFor } from "./loaderHelpers";

describe("glint fields", () => {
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
        "levels[0].glintFields[0]: amount 2 is below its 3 glint tiles; each tile needs at least 1",
      ]);
    });

    it("accepts an amount equal to the glint tile count", () => {
      expect(problemsFor(fieldsAt([{ x: 3, y: 2, radius: 1, amount: 3 }]))).toEqual([]);
    });
  });

  describe("glint fields clipped at the map edge", () => {
    const SIDE = 5;
    const edgeProblems = (glintAt: [number, number], field: object): string[] =>
      problemsFor((d) => {
        const glintIndex = glintAt[1] * SIDE + glintAt[0];
        patchLevelMap(d, {
          width: SIDE,
          height: SIDE,
          tiles: Array.from({ length: SIDE * SIDE }, (_, i) => {
            if (i === 0) return "rock";
            return i === glintIndex ? "glint" : "sand";
          }),
        });
        patch(d.levels, 0, {
          enemy: { faction: "ember", start: { x: 4, y: 4 }, buildOrder: [], waves: [] },
          wyrms: { count: 0, spawn: [], params: { warningRange: 12000 } },
          glintFields: [field],
        });
      });

    it.each<[string, [number, number], object]>([
      [
        "counts a glint tile in column 0 for a field on the left edge",
        [0, 3],
        { x: 0, y: 3, radius: 1, amount: 1 },
      ],
      [
        "counts a glint tile in row 0 for a field on the top edge",
        [2, 0],
        { x: 2, y: 0, radius: 1, amount: 1 },
      ],
    ])("%s", (_name, glintAt, field) => {
      expect(edgeProblems(glintAt, field)).toEqual([]);
    });

    it.each<[string, [number, number], object, string]>([
      [
        "does not read a glint tile wrapped from the right edge",
        [0, 2],
        { x: 4, y: 1, radius: 1, amount: 1 },
        "levels[0].glintFields[0]: no glint tile within radius 1 of (4,1)",
      ],
      [
        "does not read a glint tile wrapped from the left edge",
        [4, 2],
        { x: 0, y: 3, radius: 1, amount: 1 },
        "levels[0].glintFields[0]: no glint tile within radius 1 of (0,3)",
      ],
    ])("%s", (_name, glintAt, field, message) => {
      expect(edgeProblems(glintAt, field)).toEqual([message]);
    });
  });
});
