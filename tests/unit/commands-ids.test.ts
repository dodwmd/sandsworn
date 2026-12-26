import { describe, expect, it } from "vitest";
import type { Command } from "../../src/sim/commands";
import { makeSim, rejections } from "./sim-fixture";

interface Probe {
  name: string;
  build: (value: unknown, mine: number) => unknown;
}

const idFields: Probe[] = [
  {
    name: "queueStructure.structureId",
    build: (v) => ({ type: "queueStructure", player: 0, structureId: v }),
  },
  {
    name: "placeStructure.structureId",
    build: (v) => ({ type: "placeStructure", player: 0, structureId: v, x: 1, y: 1 }),
  },
  {
    name: "cancelQueue.itemId",
    build: (v) => ({ type: "cancelQueue", player: 0, itemId: v }),
  },
  {
    name: "queueUnit.unitId",
    build: (v, mine) => ({ type: "queueUnit", player: 0, producerId: mine, unitId: v }),
  },
];

const badValues: [string, unknown][] = [
  ["string", "x"],
  ["numeric string", "4"],
  ["bigint", 10n],
  ["NaN", Number.NaN],
  ["fractional", 1.5],
  ["negative", -1],
  ["infinity", Number.POSITIVE_INFINITY],
  ["date", new Date(0)],
  ["nested object", { a: new Date(0) }],
  ["array", [1]],
  ["null", null],
];

describe.each(idFields)("$name", ({ build }) => {
  it("rejects a missing value", () => {
    const { sim, mine } = makeSim();
    const command = build(undefined, mine) as Record<string, unknown>;
    expect(rejections(sim, command, 0)).toEqual(["malformedCommand"]);
  });

  it.each(badValues)("rejects a %s value as malformedCommand", (_name, value) => {
    const { sim, mine } = makeSim();
    expect(rejections(sim, build(value, mine), 0)).toEqual(["malformedCommand"]);
  });

  it("accepts a plain non-negative integer", () => {
    const { sim, mine } = makeSim();
    sim.submit(build(4, mine) as Command, 0);
    expect(sim.step()).toEqual([]);
    expect(sim.log).toHaveLength(1);
  });
});

describe("mixed batches", () => {
  it("never log anything that JSON cannot serialise", () => {
    const { sim, mine } = makeSim();
    for (const { build } of idFields) {
      for (const [, value] of badValues) sim.submit(build(value, mine) as Command, 0);
      sim.submit(build(undefined, mine) as Command, 0);
      sim.submit(build(3, mine) as Command, 0);
    }
    const events = sim.step();
    expect(events.every((e) => e.type === "commandRejected")).toBe(true);
    expect(() => JSON.stringify(sim.log)).not.toThrow();
    expect(sim.log).toHaveLength(idFields.length);
    expect(JSON.parse(JSON.stringify(sim.log))).toEqual(sim.log);
  });
});
