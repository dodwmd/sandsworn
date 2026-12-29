import { describe, expect, it } from "vitest";
import { hashWorld } from "../../src/sim/hash";
import { createWorld } from "../../src/sim/world";

const wyrm = { def: 3, hp: 9, tileX: 4, tileY: 5, resurfaceTick: 60 };

function worldWith(submerged: readonly (typeof wyrm)[]): string {
  const world = createWorld({ width: 4, height: 3, seed: 9, players: [] });
  world.submerged.push(...submerged);
  return hashWorld(world);
}

describe("hashWorld submerged wyrms", () => {
  it("changes when a wyrm is submerged", () => {
    expect(worldWith([wyrm])).not.toBe(worldWith([]));
  });

  it.each([{ def: 4 }, { hp: 8 }, { tileX: 5 }, { tileY: 6 }, { resurfaceTick: 61 }])(
    "changes when the submerged wyrm differs by %o",
    (patch) => {
      expect(worldWith([{ ...wyrm, ...patch }])).not.toBe(worldWith([wyrm]));
    },
  );

  it("changes with the number of submerged wyrms", () => {
    expect(worldWith([wyrm, wyrm])).not.toBe(worldWith([wyrm]));
  });
});
