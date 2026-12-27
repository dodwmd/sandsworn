import { describe, expect, it } from "vitest";
import { EntityKind } from "../../src/sim/defs";
import { flierLookup, isFlierClass, isGroundBody } from "../../src/sim/fliers";
import { createWorld, spawnEntity } from "../../src/sim/world";

const DEFS = { structure: 0, ground: 1, air: 2 };
const lookup = flierLookup({
  unitAt: (index) => {
    if (index === DEFS.ground) return { class: "vehicle" };
    return index === DEFS.air ? { class: "air" } : undefined;
  },
});

function worldWith(def: number): { world: ReturnType<typeof createWorld>; id: number } {
  const world = createWorld({ width: 4, height: 4, seed: 1, players: [] });
  const kind = def === DEFS.structure ? EntityKind.structure : EntityKind.unit;
  return { world, id: spawnEntity(world, { def, kind, owner: 0, x: 0, y: 0, hp: 1 }) };
}

describe("flierLookup", () => {
  it("is true only for units of class air", () => {
    expect([DEFS.structure, DEFS.ground, DEFS.air, 9].map(lookup)).toEqual([
      false,
      false,
      true,
      false,
    ]);
  });
});

describe("isFlierClass", () => {
  it("is true only for the class air", () => {
    expect(["air", "vehicle", "worm", "harvester", "infantry", ""].map(isFlierClass)).toEqual([
      true,
      false,
      false,
      false,
      false,
      false,
    ]);
  });
});

describe("isGroundBody", () => {
  it("is true for an uncarried non-flier", () => {
    const { world, id } = worldWith(DEFS.ground);
    expect(isGroundBody(world.store, lookup, id)).toBe(true);
  });

  it("is true for a structure", () => {
    const { world, id } = worldWith(DEFS.structure);
    expect(isGroundBody(world.store, lookup, id)).toBe(true);
  });

  it("is false for a flier", () => {
    const { world, id } = worldWith(DEFS.air);
    expect(isGroundBody(world.store, lookup, id)).toBe(false);
  });

  it("is false for a carried unit, even carried by lifter 0", () => {
    const { world, id } = worldWith(DEFS.ground);
    world.store.carriedBy[id] = 0;
    expect(isGroundBody(world.store, lookup, id)).toBe(false);
  });
});
