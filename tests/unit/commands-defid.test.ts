import { describe, expect, it } from "vitest";
import type { Command } from "../../src/sim/commands";
import { MAX_DEF_ID_LENGTH } from "../../src/shared/def-id";
import { makeSim, rejections } from "./sim-fixture";

const defFields: { name: string; build: (value: unknown, mine: number) => unknown }[] = [
  {
    name: "queueStructure.structureId",
    build: (v) => ({ type: "queueStructure", player: 0, structureId: v }),
  },
  {
    name: "placeStructure.structureId",
    build: (v) => ({ type: "placeStructure", player: 0, structureId: v, x: 1, y: 1 }),
  },
  {
    name: "queueUnit.unitId",
    build: (v, mine) => ({ type: "queueUnit", player: 0, producerId: mine, unitId: v }),
  },
];

const goodIds = ["refinery", "yard", "scout-buggy", "meridian-slab-works", "a", "mk2-tank"];

const badIds: [string, unknown][] = [
  ["number", 4],
  ["numeric string", "4"],
  ["empty", ""],
  ["oversized", "a".repeat(MAX_DEF_ID_LENGTH + 1)],
  ["upper case", "Refinery"],
  ["upper case after first", "scout-Buggy"],
  ["upper case second char", "sCout"],
  ["digit first", "4yard"],
  ["underscore", "scout_buggy"],
  ["leading underscore", "_yard"],
  ["space", "scout buggy"],
  ["slash", "a/b"],
  ["dot", "a.b"],
  ["unicode", "réfinery"],
  ["newline", "yard\n"],
  ["leading hyphen", "-yard"],
  ["null", null],
  ["array", ["yard"]],
  ["object", { id: "yard" }],
  ["undefined", undefined],
];

describe.each(defFields)("$name", ({ build }) => {
  it.each(goodIds)("accepts the string id %s", (id) => {
    const { sim, mine } = makeSim();
    sim.submit(build(id, mine) as Command, 0);
    expect(sim.step()).toEqual([]);
    expect(sim.log).toHaveLength(1);
  });

  it("accepts an id at the maximum length", () => {
    const { sim, mine } = makeSim();
    sim.submit(build("a".repeat(MAX_DEF_ID_LENGTH), mine) as Command, 0);
    expect(sim.step()).toEqual([]);
  });

  it.each(badIds)("rejects a %s as malformedCommand", (_name, value) => {
    const { sim, mine } = makeSim();
    expect(rejections(sim, build(value, mine), 0)).toEqual(["malformedCommand"]);
  });
});
