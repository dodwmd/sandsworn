import { describe, expect, it } from "vitest";
import { patch } from "./loaderFixtures";
import { expectProblem, messageFor, patchLevelMap, problemsFor } from "./loaderHelpers";

describe("loadGameData map errors", () => {
  it("names the bad row and column when a tiled map has one unknown legend character", () => {
    const message = messageFor((d) => {
      patch(d.levels, 0, { map: { width: 4, height: 3, rows: ["##..", "#.x.", "..gg"] } });
    });
    expect(message).toContain("levels[0].map.rows[1]: unknown legend character 'x' at column 2");
    expect(message).not.toContain("Invalid input");
  });

  it("rejects a row of the wrong width", () => {
    expectProblem((d) => {
      patch(d.levels, 0, { map: { width: 4, height: 3, rows: ["##..", "#..", "..gg"] } });
    }, "levels[0].map.rows[1]: row is 3 characters wide, expected 4");
  });

  it("rejects a row count that differs from the height", () => {
    expectProblem((d) => {
      patch(d.levels, 0, { map: { width: 4, height: 3, rows: ["##..", "#..g"] } });
    }, "levels[0].map.rows: 2 rows, expected 3");
  });

  it("rejects more rows than the height", () => {
    expectProblem((d) => {
      patch(d.levels, 0, { map: { width: 2, height: 1, rows: ["..", ".."] } });
    }, "levels[0].map.rows: 2 rows, expected 1");
  });

  it("names the bad field when a generator map is invalid", () => {
    const message = messageFor((d) => {
      patchLevelMap(d, { width: 4, height: 3, generator: "noise", seed: 1.5 });
    });
    expect(message).toContain("levels[0].map.seed:");
  });

  it("reports row paths, not generator fields, when every row of a tiled map is invalid", () => {
    const message = messageFor((d) => {
      patch(d.levels, 0, { map: { width: 4, height: 3, rows: ["RRRR", "RRRR", "RRRR"] } });
    });
    expect(message).toContain("levels[0].map.rows[0]:");
    expect(message).toContain("levels[0].map.rows[2]:");
    expect(message).not.toContain("generator");
    expect(message).not.toContain("seed");
  });

  it("reports generator fields, not rows, when a generator map has two bad fields", () => {
    const message = messageFor((d) => {
      patchLevelMap(d, { width: 4, height: 3, generator: "", seed: 1.5 });
    });
    expect(message).toContain("levels[0].map.generator:");
    expect(message).toContain("levels[0].map.seed:");
    expect(message).not.toContain("rows");
  });

  it("asks for rows when a map has neither rows nor a generator", () => {
    const message = messageFor((d) => {
      patchLevelMap(d, { width: 4, height: 3 });
    });
    expect(message).toContain("levels[0].map.rows: Invalid input: expected array");
  });

  it("reports only the unrecognized key when a rows map also carries generator fields", () => {
    const problems = problemsFor((d) => {
      patchLevelMap(d, {
        width: 4,
        height: 3,
        rows: ["RRRR", "RRRR", "RRRR"],
        generator: "n",
        seed: 1,
      });
    });
    expect(problems).toEqual(['levels[0].map: Unrecognized key: "rows"']);
  });

  it("reports generator fields, not rows, when every generator field has the wrong type", () => {
    const problems = problemsFor((d) => {
      patchLevelMap(d, { width: "a", height: "b", generator: 1, seed: "s" });
    });
    expect(problems).toEqual([
      expect.stringMatching(/^levels\[0\]\.map\.width:/),
      expect.stringMatching(/^levels\[0\]\.map\.height:/),
      expect.stringMatching(/^levels\[0\]\.map\.generator:/),
      expect.stringMatching(/^levels\[0\]\.map\.seed:/),
    ]);
  });

  it("names the misspelled generator key as unrecognized and asks for the generator", () => {
    const problems = problemsFor((d) => {
      patchLevelMap(d, { width: 4, height: 3, generater: "noise", seed: 1 });
    });
    expect(problems).toEqual([
      "levels[0].map.generator: Invalid input: expected string, received undefined",
      'levels[0].map: Unrecognized key: "generater"',
    ]);
  });
});
