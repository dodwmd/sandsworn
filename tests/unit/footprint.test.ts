import { describe, expect, it } from "vitest";
import { EntityKind } from "../../src/sim/defs";
import { footprintFor } from "../../src/sim/footprint";
import { createWorld, spawnEntity, type Player } from "../../src/sim/world";
import { defs, FORT, SCOUT } from "./support/fogFixture";

const players: Player[] = [
  { id: 0, factionId: "a", supplies: 0, powerProduced: 0, powerUsed: 0, isAI: false },
];

function spawn(kind: number, def: number): { world: ReturnType<typeof createWorld>; id: number } {
  const world = createWorld({ width: 8, height: 8, seed: 1, players });
  return { world, id: spawnEntity(world, { def, kind, owner: 0, x: 0, y: 0, hp: 10 }) };
}

describe("footprintFor", () => {
  it("is one cell for a unit", () => {
    const { world, id } = spawn(EntityKind.unit, SCOUT);
    expect(footprintFor(world, id, defs)).toEqual({ w: 1, h: 1 });
  });

  it("is the def footprint for a structure", () => {
    const { world, id } = spawn(EntityKind.structure, FORT);
    expect(footprintFor(world, id, defs)).toEqual({ w: 3, h: 3 });
  });

  it("fails loudly for a structure without a def", () => {
    const { world, id } = spawn(EntityKind.structure, 99);
    expect(() => footprintFor(world, id, defs)).toThrow(RangeError);
  });
});
