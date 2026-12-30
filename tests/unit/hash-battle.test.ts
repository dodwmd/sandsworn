import { describe, expect, it } from "vitest";
import { hashWorld } from "../../src/sim/hash";
import { createWorld, type Player } from "../../src/sim/world";

const players: Player[] = [
  { id: 0, factionId: "a", supplies: 100, powerProduced: 0, powerUsed: 0, isAI: false },
  { id: 1, factionId: "b", supplies: 50, powerProduced: 0, powerUsed: 0, isAI: true },
];

function hashWithEngaged(seat: number | undefined): string {
  const world = createWorld({ width: 4, height: 3, seed: 9, players });
  if (seat !== undefined) world.battle.engaged[seat] = 1;
  return hashWorld(world);
}

describe("hashWorld battle state", () => {
  it("changes when a seat's engaged latch is set, for each seat", () => {
    const base = hashWithEngaged(undefined);
    expect(hashWithEngaged(0)).not.toBe(base);
    expect(hashWithEngaged(1)).not.toBe(base);
    expect(hashWithEngaged(0)).not.toBe(hashWithEngaged(1));
  });
});
