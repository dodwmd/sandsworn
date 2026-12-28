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

const at = (structure: string, x: number, y: number): Raw => ({ structure, x, y });
const power = at("power", 2, 0);
const refinery = at("refinery", 4, 0);

describe("starting structures checks", () => {
  it("accepts a power plant and a refinery beside each yard", () => {
    const enemy = [at("power", 4, 4), at("refinery", 4, 6)];
    expect(problemsFor(seats([power, refinery], enemy))).toEqual([]);
  });

  it("accepts a seat that starts with nothing", () => {
    expect(problemsFor(seats([]))).toEqual([]);
  });

  it("rejects an unknown structure id", () => {
    expect(problemsFor(seats([at("ghost", 2, 0)]))).toEqual([
      `${SEAT_PATH}.player[0]: structure 'ghost' is not a structure`,
    ]);
  });

  it("rejects a unit id used as a structure", () => {
    expect(problemsFor(seats([at("trooper", 2, 0)]))).toEqual([
      `${SEAT_PATH}.player[0]: structure 'trooper' is not a structure`,
    ]);
  });

  it("rejects a structure a house cannot field", () => {
    const problems = problemsFor((d) => {
      seats([power])(d);
      patch(d.factions, 0, { structures: ["yard"] });
    });
    expect(problems).toContain(
      `${SEAT_PATH}.player[0]: faction 'ash' cannot field starting structure 'power'`,
    );
  });

  it("rejects a footprint that leaves the map", () => {
    expect(problemsFor(seats([at("power", 9, 0)]))).toEqual([
      `${SEAT_PATH}.player[0]: 'power' at (9,0) is outside the map`,
    ]);
  });

  it("rejects a footprint on sand", () => {
    expect(problemsFor(seats([at("power", 8, 6)]))).toEqual([
      `${SEAT_PATH}.player[0]: 'power' at (8,6) is not on rock`,
    ]);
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

  it("rejects a footprint over the yard", () => {
    expect(problemsFor(seats([at("power", 1, 1)]))).toEqual([
      `${SEAT_PATH}.player[0]: 'power' at (1,1) overlaps the yard`,
    ]);
  });

  it("rejects a footprint over an earlier entry", () => {
    expect(problemsFor(seats([power, at("power", 3, 1)]))).toEqual([
      `${SEAT_PATH}.player[1]: 'power' at (3,1) overlaps player[0]`,
    ]);
  });

  it("rejects a footprint over the other seat's yard", () => {
    expect(problemsFor(seats([at("power", 6, 4)]))).toEqual([
      `${SEAT_PATH}.player[0]: 'power' at (6,4) overlaps the enemy yard`,
    ]);
    expect(problemsFor(seats([], [at("power", 0, 0)]))).toEqual([
      `${SEAT_PATH}.enemy[0]: 'power' at (0,0) overlaps the player yard`,
    ]);
  });

  it("rejects an enemy footprint over a player entry", () => {
    expect(problemsFor(seats([power], [at("power", 3, 1)]))).toEqual([
      `${SEAT_PATH}.enemy[0]: 'power' at (3,1) overlaps player[0]`,
    ]);
  });

  it("rejects a structure whose requirement the seat does not start with", () => {
    expect(problemsFor(seats([refinery]))).toEqual([
      `${SEAT_PATH}.player[0]: 'refinery' requires 'power', which the seat does not start with`,
      `${SEAT_PATH}.player: draws 30 power but produces 0`,
    ]);
  });

  it("accepts a requirement listed after the structure that needs it", () => {
    expect(problemsFor(seats([refinery, power]))).toEqual([]);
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

  it("checks the enemy seat the same way", () => {
    expect(problemsFor(seats([], [at("ghost", 8, 4)]))).toEqual([
      `${SEAT_PATH}.enemy[0]: structure 'ghost' is not a structure`,
    ]);
  });

  it("checks the enemy seat against every house when the level says opposite", () => {
    const problems = problemsFor((d) => {
      seats([], [at("power", 8, 4)])(d);
      patch(d.levels, 0, { enemy: enemyOf(d, { faction: "opposite" }) });
      patch(d.factions, 1, { structures: ["yard"] });
    });
    expect(problems).toContain(
      `${SEAT_PATH}.enemy[0]: faction 'ember' cannot field starting structure 'power'`,
    );
  });
});
