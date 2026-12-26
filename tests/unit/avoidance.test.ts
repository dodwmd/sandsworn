import { describe, expect, it } from "vitest";
import { Occupancy, stepOrigin } from "../../src/sim/avoidance";
import { Order } from "../../src/sim/orders";
import { ONE, fromInt } from "../../src/sim/fixed";
import { createWorld, spawnEntity, type World } from "../../src/sim/world";

function makeWorld(): World {
  return createWorld({ width: 6, height: 6, seed: 1, players: [] });
}

function spawnAt(world: World, x: number, y: number): number {
  return spawnEntity(world, { def: 0, kind: 1, owner: 0, x, y, hp: 1 });
}

describe("Occupancy", () => {
  it("claims the tile of a resting unit for that unit only", () => {
    const world = makeWorld();
    const id = spawnAt(world, fromInt(2), fromInt(3));
    const other = spawnAt(world, fromInt(5), fromInt(5));
    const occupancy = Occupancy.from(world);
    expect(occupancy.isFreeFor(id, 2, 3)).toBe(true);
    expect(occupancy.isFreeFor(other, 2, 3)).toBe(false);
    expect(occupancy.isFreeFor(other, 4, 4)).toBe(true);
  });

  it("claims both tiles of a unit in mid-step", () => {
    const world = makeWorld();
    const id = spawnAt(world, fromInt(1) + ONE / 2, fromInt(1) + ONE / 2);
    world.paths.assign(id, [{ x: 2, y: 2 }]);
    world.store.stepping[id] = 1;
    const occupancy = Occupancy.from(world);
    const other = spawnAt(world, fromInt(5), fromInt(5));
    expect(occupancy.isFreeFor(other, 1, 1)).toBe(false);
    expect(occupancy.isFreeFor(other, 2, 2)).toBe(false);
    expect(stepOrigin(world, id)).toEqual({ x: 1, y: 1 });
  });

  it("releases a tile only for the unit that holds it", () => {
    const world = makeWorld();
    const id = spawnAt(world, fromInt(2), fromInt(2));
    const other = spawnAt(world, fromInt(5), fromInt(5));
    const occupancy = Occupancy.from(world);
    occupancy.release(other, 2, 2);
    expect(occupancy.isFreeFor(other, 2, 2)).toBe(false);
    occupancy.release(id, 2, 2);
    expect(occupancy.isFreeFor(other, 2, 2)).toBe(true);
  });

  it("ignores claims and releases outside the grid", () => {
    const world = makeWorld();
    const id = spawnAt(world, fromInt(0), fromInt(0));
    const other = spawnAt(world, fromInt(5), fromInt(5));
    const occupancy = Occupancy.from(world);
    occupancy.claim(id, -1, 0);
    occupancy.claim(id, 6, 0);
    occupancy.release(id, 0, 6);
    expect(occupancy.isFreeFor(id, 0, 0)).toBe(true);
    expect(occupancy.isFreeFor(other, 0, 1)).toBe(true);
  });

  it("exposes a blocked predicate from the point of view of one unit", () => {
    const world = makeWorld();
    const a = spawnAt(world, fromInt(1), fromInt(1));
    const b = spawnAt(world, fromInt(2), fromInt(1));
    const blocked = Occupancy.from(world).blockedFor(a, false);
    expect(blocked(1, 1)).toBe(false);
    expect(blocked(2, 1)).toBe(true);
    expect(blocked(3, 3)).toBe(false);
    expect(b).not.toBe(a);
  });

  it("lets planning pass through moving units unless asked to include them", () => {
    const world = makeWorld();
    const a = spawnAt(world, fromInt(1), fromInt(1));
    const mover = spawnAt(world, fromInt(2), fromInt(1));
    world.store.order[mover] = Order.Move;
    const occupancy = Occupancy.from(world);
    expect(occupancy.blockedFor(a, false)(2, 1)).toBe(false);
    expect(occupancy.blockedFor(a, true)(2, 1)).toBe(true);
  });

  it("treats a unit that is mid-step as moving even without a move order", () => {
    const world = makeWorld();
    const a = spawnAt(world, fromInt(1), fromInt(1));
    const stepper = spawnAt(world, fromInt(2), fromInt(1));
    world.paths.assign(stepper, [{ x: 3, y: 1 }]);
    world.store.stepping[stepper] = 1;
    expect(Occupancy.from(world).blockedFor(a, false)(2, 1)).toBe(false);
  });
});
