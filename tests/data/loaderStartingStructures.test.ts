import { describe, expect, it } from "vitest";
import { patch, type Raw, type RawData } from "./loaderFixtures";
import { patchLevelMap, problemsFor } from "./loaderHelpers";

const WIDTH = 10;
const HEIGHT = 8;
const SEAT_PATH = "levels[0].startingStructures";

function enemyOf(d: RawData, changes: Raw): Raw {
  return { ...(d.levels[0].enemy as Raw), start: { x: 6, y: 4 }, ...changes };
}

function arena(d: RawData): void {
  const tiles = Array.from({ length: WIDTH * HEIGHT }, () => "rock");
  tiles[WIDTH * 6 + 9] = "sand";
  tiles[WIDTH * 7 + 9] = "glint";
  patchLevelMap(d, { width: WIDTH, height: HEIGHT, tiles });
  patch(d.structures, 0, { power: 0 });
  patch(d.structures, 1, { power: 100 });
  patch(d.structures, 2, { power: -30 });
  patch(d.levels, 0, {
    startingSlabs: [{ x: 0, y: 0, w: WIDTH - 1, h: HEIGHT }],
    glintFields: [{ x: 9, y: 7, radius: 1, amount: 5 }],
    wyrms: {
      count: 2,
      spawn: [
        { x: 9, y: 6 },
        { x: 9, y: 7 },
      ],
      params: { warningRange: 12000 },
    },
    enemy: enemyOf(d, {}),
  });
}

function seats(player: Raw[], enemy: Raw[] = []): (d: RawData) => void {
  return (d) => {
    arena(d);
    patch(d.levels, 0, { startingStructures: { player, enemy } });
  };
}

function withTile(x: number, y: number, terrain: string): (d: RawData) => void {
  return (d) => {
    const map = d.levels[0].map as { rows: string[] };
    const glyph = terrain === "glint" ? "g" : ".";
    map.rows[y] = map.rows[y].slice(0, x) + glyph + map.rows[y].slice(x + 1);
  };
}

const at = (structure: string, x: number, y: number): Raw => ({ structure, x, y });
const power = at("power", 2, 0);
const refinery = at("refinery", 4, 0);

interface Tweaked {
  tweak: (d: RawData) => void;
  player: Raw[];
  enemy: Raw[];
  message: string;
}

describe("starting structures checks", () => {
  it.each<[string, Raw[], Raw[]]>([
    [
      "accepts a power plant and a refinery beside each yard",
      [power, refinery],
      [at("power", 4, 4), at("refinery", 4, 6)],
    ],
    ["accepts a seat that starts with nothing", [], []],
    ["accepts a requirement listed after the structure that needs it", [refinery, power], []],
  ])("%s", (_name, player, enemy) => {
    expect(problemsFor(seats(player, enemy))).toEqual([]);
  });

  it.each<[string, Raw[], Raw[], string[]]>([
    [
      "an unknown structure id",
      [at("ghost", 2, 0)],
      [],
      ["player[0]: structure 'ghost' is not a structure"],
    ],
    [
      "a unit id used as a structure",
      [at("trooper", 2, 0)],
      [],
      ["player[0]: structure 'trooper' is not a structure"],
    ],
    [
      "a footprint that leaves the map",
      [at("power", 9, 0)],
      [],
      ["player[0]: 'power' at (9,0) is outside the map"],
    ],
    [
      "a footprint on sand",
      [at("power", 8, 6)],
      [],
      ["player[0]: 'power' at (8,6) is not on rock"],
    ],
    [
      "a footprint over the yard",
      [at("power", 1, 1)],
      [],
      ["player[0]: 'power' at (1,1) overlaps the yard"],
    ],
    [
      "a footprint over an earlier entry",
      [power, at("power", 3, 1)],
      [],
      ["player[1]: 'power' at (3,1) overlaps player[0]"],
    ],
    [
      "a player footprint over the enemy yard",
      [at("power", 6, 4)],
      [],
      ["player[0]: 'power' at (6,4) overlaps the enemy yard"],
    ],
    [
      "an enemy footprint over the player yard",
      [],
      [at("power", 0, 0)],
      ["enemy[0]: 'power' at (0,0) overlaps the player yard"],
    ],
    [
      "an enemy footprint over a player entry",
      [power],
      [at("power", 3, 1)],
      ["enemy[0]: 'power' at (3,1) overlaps player[0]"],
    ],
    [
      "an unknown structure id on the enemy seat",
      [],
      [at("ghost", 8, 4)],
      ["enemy[0]: structure 'ghost' is not a structure"],
    ],
    [
      "a structure whose requirement the seat does not start with",
      [refinery],
      [],
      [
        "player[0]: 'refinery' requires 'power', which the seat does not start with",
        "player: draws 30 power but produces 0",
      ],
    ],
  ])("rejects %s", (_name, player, enemy, messages) => {
    expect(problemsFor(seats(player, enemy))).toEqual(
      messages.map((message) => `${SEAT_PATH}.${message}`),
    );
  });

  it.each<[string, Tweaked]>([
    [
      "rejects a structure a house cannot field",
      {
        tweak: (d) => {
          patch(d.factions, 0, { structures: ["yard"] });
        },
        player: [power],
        enemy: [],
        message: "player[0]: faction 'ash' cannot field starting structure 'power'",
      },
    ],
    [
      "checks the enemy seat against every house when the level says opposite",
      {
        tweak: (d) => {
          patch(d.levels, 0, { enemy: enemyOf(d, { faction: "opposite" }) });
          patch(d.factions, 1, { structures: ["yard"] });
        },
        player: [],
        enemy: [at("power", 8, 4)],
        message: "enemy[0]: faction 'ember' cannot field starting structure 'power'",
      },
    ],
  ])("%s", (_name, { tweak, player, enemy, message }) => {
    const problems = problemsFor((d) => {
      seats(player, enemy)(d);
      tweak(d);
    });
    expect(problems).toContain(`${SEAT_PATH}.${message}`);
  });

  it.each([
    ["a glint tile", "glint"],
    ["a sand tile", "sand"],
  ])("rejects a footprint whose only non-rock tile is %s", (_name, terrain) => {
    const problems = problemsFor((d) => {
      seats([at("power", 8, 2)])(d);
      withTile(9, 3, terrain)(d);
    });
    expect(problems).toEqual([`${SEAT_PATH}.player[0]: 'power' at (8,2) is not on rock`]);
  });

  it("rejects a footprint off the starting slabs", () => {
    const problems = problemsFor((d) => {
      seats([power])(d);
      patch(d.levels, 0, { startingSlabs: [{ x: 0, y: 0, w: 2, h: 2 }] });
    });
    expect(problems).toEqual([
      `${SEAT_PATH}.player[0]: 'power' at (2,0) is not on a starting slab`,
    ]);
  });

  it("rejects a seat that draws more power than it produces", () => {
    const second = at("refinery", 6, 0);
    expect(problemsFor(seats([power, refinery, second]))).toEqual([]);
    const heavy = (d: RawData): void => {
      seats([power, refinery, second])(d);
      patch(d.structures, 2, { power: -60 });
    };
    expect(problemsFor(heavy)).toEqual([`${SEAT_PATH}.player: draws 120 power but produces 100`]);
  });
});
