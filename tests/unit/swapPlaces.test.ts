import { describe, expect, it } from "vitest";
import { Occupancy } from "../../src/sim/avoidance";
import { fromInt } from "../../src/sim/fixed";
import { swapPlaces } from "../../src/sim/swapPlaces";
import { createWorld, spawnEntity } from "../../src/sim/world";
import { NO_FLIERS } from "./support/noFliers";

describe("swapPlaces", () => {
  it("exchanges the two units' tiles and their claims on them", () => {
    const world = createWorld({ width: 6, height: 6, seed: 1, players: [] });
    const spawn = (x: number, y: number): number =>
      spawnEntity(world, { def: 1, kind: 1, owner: 0, x: fromInt(x), y: fromInt(y), hp: 1 });
    const mover = spawn(1, 2);
    const other = spawn(2, 3);
    const occupancy = Occupancy.from(world, [], NO_FLIERS);
    swapPlaces(world, occupancy, mover, other);
    expect([world.store.x[mover], world.store.y[mover]]).toEqual([fromInt(2), fromInt(3)]);
    expect([world.store.x[other], world.store.y[other]]).toEqual([fromInt(1), fromInt(2)]);
    expect(occupancy.ownerAt(2, 3)).toBe(mover);
    expect(occupancy.ownerAt(1, 2)).toBe(other);
  });
});
