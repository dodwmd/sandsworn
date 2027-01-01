import { describe, expect, it } from "vitest";
import { patch, type Raw } from "./loaderFixtures";
import { expectProblem, messageFor, patchLevelMap, problemsFor } from "./loaderHelpers";

describe("loadGameData map errors", () => {
  it.each<[string, Raw, string[], string[]]>([
    [
      "names the bad row and column when a tiled map has one unknown legend character",
      { width: 4, height: 3, rows: ["##..", "#.x.", "..gg"] },
      ["levels[0].map.rows[1]: unknown legend character 'x' at column 2"],
      ["Invalid input"],
    ],
    [
      "names the bad field when a generator map is invalid",
      { width: 4, height: 3, generator: "noise", seed: 1.5 },
      ["levels[0].map.seed:"],
      [],
    ],
    [
      "reports row paths, not generator fields, when every row of a tiled map is invalid",
      { width: 4, height: 3, rows: ["RRRR", "RRRR", "RRRR"] },
      ["levels[0].map.rows[0]:", "levels[0].map.rows[2]:"],
      ["generator", "seed"],
    ],
    [
      "reports generator fields, not rows, when a generator map has two bad fields",
      { width: 4, height: 3, generator: "", seed: 1.5 },
      ["levels[0].map.generator:", "levels[0].map.seed:"],
      ["rows"],
    ],
    [
      "asks for rows when a map has neither rows nor a generator",
      { width: 4, height: 3 },
      ["levels[0].map.rows: Invalid input: expected array"],
      [],
    ],
  ])("%s", (_name, map, present, absent) => {
    const message = messageFor((d) => {
      patchLevelMap(d, map);
    });
    for (const fragment of present) expect(message).toContain(fragment);
    for (const fragment of absent) expect(message).not.toContain(fragment);
  });

  it.each<[string, Raw, string]>([
    [
      "rejects a row of the wrong width",
      { width: 4, height: 3, rows: ["##..", "#..", "..gg"] },
      "levels[0].map.rows[1]: row is 3 characters wide, expected 4",
    ],
    [
      "rejects a row count that differs from the height",
      { width: 4, height: 3, rows: ["##..", "#..g"] },
      "levels[0].map.rows: 2 rows, expected 3",
    ],
    [
      "rejects more rows than the height",
      { width: 2, height: 1, rows: ["..", ".."] },
      "levels[0].map.rows: 2 rows, expected 1",
    ],
  ])("%s", (_name, map, message) => {
    expectProblem((d) => {
      patch(d.levels, 0, { map });
    }, message);
  });

  it.each<[string, Raw, unknown[]]>([
    [
      "reports only the unrecognized key when a rows map also carries generator fields",
      { width: 4, height: 3, rows: ["RRRR", "RRRR", "RRRR"], generator: "n", seed: 1 },
      ['levels[0].map: Unrecognized key: "rows"'],
    ],
    [
      "reports generator fields, not rows, when every generator field has the wrong type",
      { width: "a", height: "b", generator: 1, seed: "s" },
      [
        expect.stringMatching(/^levels\[0\]\.map\.width:/),
        expect.stringMatching(/^levels\[0\]\.map\.height:/),
        expect.stringMatching(/^levels\[0\]\.map\.generator:/),
        expect.stringMatching(/^levels\[0\]\.map\.seed:/),
      ],
    ],
    [
      "names the misspelled generator key as unrecognized and asks for the generator",
      { width: 4, height: 3, generater: "noise", seed: 1 },
      [
        "levels[0].map.generator: Invalid input: expected string, received undefined",
        'levels[0].map: Unrecognized key: "generater"',
      ],
    ],
  ])("%s", (_name, map, expected) => {
    const problems = problemsFor((d) => {
      patchLevelMap(d, map);
    });
    expect(problems).toEqual(expected);
  });
});
