import { NO_FLIERS } from "./support/noFliers";
import { describe, expect, it } from "vitest";
import { Occupancy, stepOrigin } from "../../src/sim/avoidance";
import { Order, Stepping } from "../../src/sim/orderState";
import { ONE, fromInt } from "../../src/sim/fixed";
import { HarvestState } from "../../src/sim/harvestState";
import { EntityKind } from "../../src/sim/defs";
import type { Footprint } from "../../src/sim/footprints";
import { createWorld, spawnEntity, type World } from "../../src/sim/world";

const WALKER_DEF = 1;
const STRUCTURE_DEF = 2;
const DEF_WITHOUT_FOOTPRINT = 4;

const NO_STRUCTURES: readonly Footprint[] = [];

const footprintsOf = (footprint: Footprint): Footprint[] =>
  Array.from({ length: STRUCTURE_DEF + 1 }, () => footprint);

function makeWorld(): World {
  return createWorld({ width: 6, height: 6, seed: 1, players: [] });
}

function spawnAt(world: World, x: number, y: number): number {
  return spawnEntity(world, { def: WALKER_DEF, kind: 1, owner: 0, x, y, hp: 1 });
}

describe("Occupancy", () => {
  it("claims every tile of a structure footprint for the structure and parks it", () => {
    const world = makeWorld();
    const yard = spawnEntity(world, {
      def: STRUCTURE_DEF,
      kind: EntityKind.structure,
      owner: 0,
      x: fromInt(1),
      y: fromInt(2),
      hp: 1,
    });
    const walker = spawnAt(world, fromInt(5), fromInt(5));
    const occupancy = Occupancy.from(world, footprintsOf({ w: 3, h: 2 }), NO_FLIERS);
    for (let y = 0; y < 6; y++) {
      for (let x = 0; x < 6; x++) {
        const inside = x >= 1 && x <= 3 && y >= 2 && y <= 3;
        expect(occupancy.isFreeFor(walker, x, y)).toBe(!inside);
        if (inside) expect(occupancy.ownerAt(x, y)).toBe(yard);
      }
    }
    expect(occupancy.parkedBlockers(walker)(3, 3)).toBe(true);
  });

  it("clips a structure footprint at the map edge", () => {
    const world = makeWorld();
    spawnEntity(world, {
      def: STRUCTURE_DEF,
      kind: EntityKind.structure,
      owner: 0,
      x: fromInt(5),
      y: fromInt(5),
      hp: 1,
    });
    const walker = spawnAt(world, fromInt(0), fromInt(0));
    const occupancy = Occupancy.from(world, footprintsOf({ w: 3, h: 3 }), NO_FLIERS);
    expect(occupancy.isFreeFor(walker, 5, 5)).toBe(false);
  });

  it("fails loudly when a structure's def has no footprint entry", () => {
    const world = makeWorld();
    spawnEntity(world, {
      def: DEF_WITHOUT_FOOTPRINT,
      kind: EntityKind.structure,
      owner: 0,
      x: 0,
      y: 0,
      hp: 1,
    });
    expect(() => Occupancy.from(world, NO_STRUCTURES, NO_FLIERS)).toThrow(
      `no footprint entry for def ${String(DEF_WITHOUT_FOOTPRINT)}`,
    );
  });

  it("claims the tile of a resting unit for that unit only", () => {
    const world = makeWorld();
    const id = spawnAt(world, fromInt(2), fromInt(3));
    const other = spawnAt(world, fromInt(5), fromInt(5));
    const occupancy = Occupancy.from(world, NO_STRUCTURES, NO_FLIERS);
    expect(occupancy.isFreeFor(id, 2, 3)).toBe(true);
    expect(occupancy.isFreeFor(other, 2, 3)).toBe(false);
    expect(occupancy.isFreeFor(other, 4, 4)).toBe(true);
  });

  it("claims both tiles of a unit in mid-step", () => {
    const world = makeWorld();
    const id = spawnAt(world, fromInt(1) + ONE / 2, fromInt(1) + ONE / 2);
    world.paths.assign(id, [{ x: 2, y: 2 }]);
    world.store.stepping[id] = 1;
    const occupancy = Occupancy.from(world, NO_STRUCTURES, NO_FLIERS);
    const other = spawnAt(world, fromInt(5), fromInt(5));
    expect(occupancy.isFreeFor(other, 1, 1)).toBe(false);
    expect(occupancy.isFreeFor(other, 2, 2)).toBe(false);
    expect(stepOrigin(world, id)).toEqual({ x: 1, y: 1 });
  });

  it("frees a tile only when no step covers it any more", () => {
    const world = makeWorld();
    const id = spawnAt(world, fromInt(2), fromInt(2));
    const other = spawnAt(world, fromInt(5), fromInt(5));
    const occupancy = Occupancy.from(world, NO_STRUCTURES, NO_FLIERS);
    occupancy.enter(other, 2, 2);
    occupancy.leave(other, 2, 2);
    expect(occupancy.isFreeFor(other, 2, 2)).toBe(false);
    occupancy.leave(id, 2, 2);
    expect(occupancy.isFreeFor(other, 2, 2)).toBe(true);
  });

  it("names a tile after a body that still holds it, never after one that left", () => {
    const world = makeWorld();
    const first = spawnAt(world, fromInt(2), fromInt(2));
    const second = spawnAt(world, fromInt(5), fromInt(5));
    const occupancy = Occupancy.from(world, NO_STRUCTURES, NO_FLIERS);
    occupancy.enter(second, 2, 2);
    expect(occupancy.ownerAt(2, 2)).toBe(second);
    occupancy.leave(second, 2, 2);
    expect(occupancy.ownerAt(2, 2)).toBe(first);
    expect(occupancy.holdCount(2, 2)).toBe(1);
  });

  it("ignores a release by a body that does not hold the tile", () => {
    const world = makeWorld();
    const holder = spawnAt(world, fromInt(2), fromInt(2));
    const stranger = spawnAt(world, fromInt(5), fromInt(5));
    const occupancy = Occupancy.from(world, NO_STRUCTURES, NO_FLIERS);
    occupancy.leave(stranger, 2, 2);
    expect(occupancy.ownerAt(2, 2)).toBe(holder);
    expect(occupancy.holdCount(2, 2)).toBe(1);
  });

  it("ignores a hold outside the grid", () => {
    const world = makeWorld();
    const id = spawnAt(world, fromInt(0), fromInt(0));
    const other = spawnAt(world, fromInt(5), fromInt(5));
    const occupancy = Occupancy.from(world, NO_STRUCTURES, NO_FLIERS);
    occupancy.enter(id, -1, 0);
    occupancy.enter(id, 6, 0);
    occupancy.enter(id, 0, 6);
    expect(occupancy.isFreeFor(id, 0, 0)).toBe(true);
    expect(occupancy.isFreeFor(other, 0, 1)).toBe(true);
  });

  it("exposes a parked-blockers predicate from the point of view of one unit", () => {
    const world = makeWorld();
    const a = spawnAt(world, fromInt(1), fromInt(1));
    const b = spawnAt(world, fromInt(2), fromInt(1));
    const blocked = Occupancy.from(world, NO_STRUCTURES, NO_FLIERS).parkedBlockers(a);
    expect(blocked(1, 1)).toBe(false);
    expect(blocked(2, 1)).toBe(true);
    expect(blocked(3, 3)).toBe(false);
    expect(b).not.toBe(a);
  });

  it("lets planning pass through moving units", () => {
    const world = makeWorld();
    const a = spawnAt(world, fromInt(1), fromInt(1));
    const mover = spawnAt(world, fromInt(2), fromInt(1));
    world.store.order[mover] = Order.Move;
    const occupancy = Occupancy.from(world, NO_STRUCTURES, NO_FLIERS);
    expect(occupancy.parkedBlockers(a)(2, 1)).toBe(false);
  });

  it("treats a unit that is mid-step as moving even without a move order", () => {
    const world = makeWorld();
    const a = spawnAt(world, fromInt(1), fromInt(1));
    const stepper = spawnAt(world, fromInt(2), fromInt(1));
    world.paths.assign(stepper, [{ x: 3, y: 1 }]);
    world.store.stepping[stepper] = Stepping.Moving;
    expect(Occupancy.from(world, NO_STRUCTURES, NO_FLIERS).parkedBlockers(a)(2, 1)).toBe(false);
  });

  describe("idle friends", () => {
    function pair(): { world: World; mover: number; other: number } {
      const world = makeWorld();
      const mover = spawnAt(world, fromInt(1), fromInt(1));
      const other = spawnAt(world, fromInt(2), fromInt(1));
      return { world, mover, other };
    }
    const friendOf = (world: World, mover: number, other: number): boolean =>
      Occupancy.from(world, footprintsOf({ w: 1, h: 1 }), NO_FLIERS).isIdleFriend(mover, other);

    it("is a parked unit of the same seat with no order", () => {
      const { world, mover, other } = pair();
      expect(friendOf(world, mover, other)).toBe(true);
    });

    it("is not a unit of another seat", () => {
      const { world, mover, other } = pair();
      world.store.owner[other] = 1;
      expect(friendOf(world, mover, other)).toBe(false);
    });

    it("is not a structure of the same seat", () => {
      const { world, mover, other } = pair();
      world.store.kind[other] = EntityKind.structure;
      world.store.def[other] = STRUCTURE_DEF;
      expect(friendOf(world, mover, other)).toBe(false);
    });

    it.each(Object.entries(HarvestState).filter(([, state]) => state !== HarvestState.Idle))(
      "is not a harvester in the %s state",
      (_name, state) => {
        const { world, mover, other } = pair();
        world.store.state[other] = state;
        expect(friendOf(world, mover, other)).toBe(false);
      },
    );

    it("is not a unit holding position", () => {
      const { world, mover, other } = pair();
      world.store.order[other] = Order.Hold;
      expect(friendOf(world, mover, other)).toBe(false);
    });

    it("is not a unit that is mid-step after a stop", () => {
      const { world, mover, other } = pair();
      world.paths.assign(other, [{ x: 3, y: 1 }]);
      world.store.stepping[other] = Stepping.Moving;
      expect(friendOf(world, mover, other)).toBe(false);
    });

    it("leaves shovable friends out of the solid blockers", () => {
      const { world, mover } = pair();
      const occupancy = Occupancy.from(world, NO_STRUCTURES, NO_FLIERS);
      expect(occupancy.solidBlockers(mover, () => true)(2, 1)).toBe(false);
      expect(occupancy.solidBlockers(mover, () => false)(2, 1)).toBe(true);
    });
  });
});
