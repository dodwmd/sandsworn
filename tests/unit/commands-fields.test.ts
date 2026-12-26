import { describe, expect, it } from "vitest";
import type { Command } from "../../src/sim/commands";
import { makeSim, rejections } from "./sim-fixture";

describe("tile validation on a non-square world", () => {
  const tileCommands: ((mine: number, x: number, y: number) => Command)[] = [
    (mine, x, y) => ({ type: "move", unitIds: [mine], x, y }),
    (mine, x, y) => ({ type: "attackMove", unitIds: [mine], x, y }),
    (mine, x, y) => ({ type: "harvest", unitIds: [mine], x, y }),
    (_mine, x, y) => ({ type: "placeStructure", player: 0, structureId: 4, x, y }),
    (_mine, x, y) => ({ type: "placeSlab", player: 0, x, y }),
    (mine, x, y) => ({ type: "liftDrop", lifterId: mine, x, y }),
    (mine, x, y) => ({ type: "setRally", producerId: mine, x, y }),
  ];

  it.each(tileCommands.map((build, index) => [index, build] as const))(
    "command %i takes x against width and y against height",
    (_index, build) => {
      const { sim, mine } = makeSim(8, 4);
      expect(rejections(sim, build(mine, 1, 6), 0)).toEqual(["invalidTile"]);
      sim.submit(build(mine, 6, 1), 0);
      expect(sim.step()).toEqual([]);
      expect(sim.log).toHaveLength(1);
    },
  );
});

describe("reason order with several faults", () => {
  const cases: [string, (mine: number, theirs: number) => unknown, string][] = [
    [
      "move: units before tile",
      (_mine, theirs) => ({ type: "move", unitIds: [theirs], x: -1, y: 1 }),
      "wrongOwner",
    ],
    [
      "move: x before y",
      (mine) => ({ type: "move", unitIds: [mine], x: -1, y: "bad" }),
      "invalidTile",
    ],
    [
      "attack: units before target",
      (_mine, theirs) => ({ type: "attack", unitIds: [theirs], targetId: "bad" }),
      "wrongOwner",
    ],
    [
      "queueStructure: player before id",
      () => ({ type: "queueStructure", player: 1, structureId: "bad" }),
      "wrongOwner",
    ],
    [
      "placeStructure: player before id and tile",
      () => ({ type: "placeStructure", player: 1, structureId: "bad", x: -1, y: 1 }),
      "wrongOwner",
    ],
    [
      "placeStructure: id before tile",
      () => ({ type: "placeStructure", player: 0, structureId: "bad", x: -1, y: 1 }),
      "malformedCommand",
    ],
    [
      "queueUnit: player before producer",
      (_mine, theirs) => ({ type: "queueUnit", player: 1, producerId: theirs, unitId: "bad" }),
      "wrongOwner",
    ],
    [
      "queueUnit: producer before unit id",
      (_mine, theirs) => ({ type: "queueUnit", player: 0, producerId: theirs, unitId: "bad" }),
      "wrongOwner",
    ],
    [
      "liftDrop: lifter before tile",
      (_mine, theirs) => ({ type: "liftDrop", lifterId: theirs, x: -1, y: 1 }),
      "wrongOwner",
    ],
    [
      "setRally: producer before tile",
      () => ({ type: "setRally", producerId: 999, x: -1, y: 1 }),
      "unknownUnit",
    ],
    [
      "liftPickup: lifter before target",
      (_mine, theirs) => ({ type: "liftPickup", lifterId: 999, targetId: theirs }),
      "unknownUnit",
    ],
    [
      "liftPickup: foreign self pickup is wrongOwner",
      (_mine, theirs) => ({ type: "liftPickup", lifterId: theirs, targetId: theirs }),
      "wrongOwner",
    ],
  ];

  it.each(cases)("%s", (_name, build, reason) => {
    const { sim, mine, theirs } = makeSim();
    expect(rejections(sim, build(mine, theirs), 0)).toEqual([reason]);
  });
});
