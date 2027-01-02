import { describe, expect, it } from "vitest";
import { EntityKind } from "../../src/sim/defs";
import { ONE, fromInt } from "../../src/sim/fixed";
import { despawnEntity, type SimEvent } from "../../src/sim/world";
import { isTargetable } from "../../src/sim/wyrm/wyrmPrey";
import {
  FLYER,
  fixtureBehavior,
  OUT_OF_TABLE_DEF,
  rig,
  spawnHut,
  spawnPrey,
  spawnWyrm,
  tilesWith,
} from "./support/wyrmFixture";

function devouredIds(events: readonly SimEvent[]): number[] {
  return events.flatMap((event) => (event.type === "unitDevoured" ? [event.id] : []));
}

describe("wyrm devouring", () => {
  it("devours a unit on sand and emits unitDevoured", () => {
    const { sim } = rig();
    spawnWyrm(sim, 5, 5);
    const prey = spawnPrey(sim, 6, 5);
    const events = sim.step();
    expect(devouredIds(events)).toEqual([prey]);
    expect(sim.world.store.isAlive(prey)).toBe(false);
  });

  it("devours at exactly the range and not one unit beyond", () => {
    const inside = rig();
    spawnWyrm(inside.sim, 5, 5);
    const edge = spawnPrey(inside.sim, 6, 5);
    expect(devouredIds(inside.sim.step())).toEqual([edge]);
    const outside = rig();
    spawnWyrm(outside.sim, 5, 5);
    const far = spawnPrey(outside.sim, 7, 5);
    outside.sim.world.store.x[far] = fromInt(6) + 1;
    expect(devouredIds(outside.sim.step())).toEqual([]);
    expect(outside.sim.world.store.isAlive(far)).toBe(true);
  });

  it("measures range on y alone", () => {
    const { sim } = rig();
    spawnWyrm(sim, 5, 5);
    const far = spawnPrey(sim, 5, 7);
    expect(devouredIds(sim.step())).toEqual([]);
    expect(sim.world.store.isAlive(far)).toBe(true);
  });

  it("clears the devoured unit's path", () => {
    const { sim } = rig();
    spawnWyrm(sim, 5, 5);
    const prey = spawnPrey(sim, 6, 5);
    sim.world.paths.assign(prey, [{ x: 7, y: 5 }]);
    sim.step();
    expect(sim.world.paths.has(prey)).toBe(false);
  });

  it("measures range on both axes", () => {
    const { sim } = rig();
    spawnWyrm(sim, 5, 5);
    const prey = spawnPrey(sim, 5, 4);
    expect(devouredIds(sim.step())).toEqual([prey]);
  });

  it.each([
    [6, 6],
    [4, 4],
    [6, 4],
    [4, 6],
  ])("devours a unit on the diagonal tile %i,%i at range one", (x, y) => {
    const { sim } = rig();
    spawnWyrm(sim, 5, 5);
    const prey = spawnPrey(sim, x, y);
    expect(devouredIds(sim.step())).toEqual([prey]);
  });

  it("measures range as the larger axis gap, so one unit past it on a diagonal is safe", () => {
    const { sim } = rig();
    spawnWyrm(sim, 5, 5);
    const prey = spawnPrey(sim, 6, 6);
    sim.world.store.x[prey] = fromInt(6) + 1;
    expect(devouredIds(sim.step())).toEqual([]);
    expect(sim.world.store.isAlive(prey)).toBe(true);
  });

  it("devours the nearest unit first", () => {
    const { sim } = rig();
    spawnWyrm(sim, 5, 5);
    spawnPrey(sim, 4, 5);
    const near = spawnPrey(sim, 5, 5);
    expect(devouredIds(sim.step())).toEqual([near]);
  });

  it("breaks a distance tie on the lowest id and devours one unit per tick", () => {
    const { sim } = rig();
    spawnWyrm(sim, 5, 5);
    const first = spawnPrey(sim, 6, 5);
    const second = spawnPrey(sim, 4, 5);
    expect(devouredIds(sim.step())).toEqual([first]);
    expect(sim.world.store.isAlive(second)).toBe(true);
  });

  it("ignores units on rock and on slab", () => {
    const { sim } = rig(1, tilesWith([[6, 5]]));
    spawnWyrm(sim, 5, 5);
    const onRock = spawnPrey(sim, 6, 5);
    const onSlab = spawnPrey(sim, 4, 5);
    sim.world.grid.setSlab(4, 5, true);
    expect(devouredIds(sim.step())).toEqual([]);
    expect(sim.world.store.isAlive(onRock) && sim.world.store.isAlive(onSlab)).toBe(true);
  });

  describe("judges a unit by the tile it stands in when it straddles a tile edge", () => {
    type Point = readonly [number, number];
    interface Straddle {
      readonly label: string;
      readonly wyrm: Point;
      readonly rock: Point;
      readonly position: Point;
      readonly devoured: boolean;
    }
    const cases: readonly Straddle[] = [
      {
        label: "x, rock behind the edge",
        wyrm: [5, 5],
        rock: [4, 5],
        position: [fromInt(4) + ONE - 1, fromInt(5)],
        devoured: false,
      },
      {
        label: "x, sand before the rock edge",
        wyrm: [5, 5],
        rock: [6, 5],
        position: [fromInt(6) - 1, fromInt(5)],
        devoured: true,
      },
      {
        label: "y, rock behind the edge",
        wyrm: [5, 5],
        rock: [5, 4],
        position: [fromInt(5), fromInt(4) + ONE - 1],
        devoured: false,
      },
      {
        label: "y, sand before the rock edge",
        wyrm: [5, 5],
        rock: [5, 6],
        position: [fromInt(5), fromInt(6) - 1],
        devoured: true,
      },
      {
        label: "x, rock at the map edge",
        wyrm: [1, 5],
        rock: [0, 5],
        position: [ONE - 1, fromInt(5)],
        devoured: false,
      },
      {
        label: "y, rock at the map edge",
        wyrm: [5, 1],
        rock: [5, 0],
        position: [fromInt(5), ONE - 1],
        devoured: false,
      },
    ];
    it.each(cases)("$label", ({ wyrm, rock, position, devoured }) => {
      const { sim } = rig(1, tilesWith([rock]));
      spawnWyrm(sim, wyrm[0], wyrm[1]);
      const prey = spawnPrey(sim, 11, 11);
      sim.world.store.x[prey] = position[0];
      sim.world.store.y[prey] = position[1];
      expect(devouredIds(sim.step())).toEqual(devoured ? [prey] : []);
      expect(sim.world.store.isAlive(prey)).toBe(!devoured);
    });
  });

  it("ignores structures, other wyrms and neutral wyrm kin", () => {
    const { sim } = rig();
    spawnWyrm(sim, 5, 5);
    const other = spawnWyrm(sim, 6, 5);
    const hut = spawnHut(sim, 5, 6);
    expect(devouredIds(sim.step())).toEqual([]);
    expect(sim.world.store.isAlive(other) && sim.world.store.isAlive(hut)).toBe(true);
  });

  it("does not devour an air unit hovering over sand inside devour range", () => {
    const { sim } = rig();
    spawnWyrm(sim, 5, 5);
    const flyer = spawnPrey(sim, 6, 5, FLYER);
    expect(devouredIds(sim.step())).toEqual([]);
    expect(sim.world.store.isAlive(flyer)).toBe(true);
  });

  it("devours the ground unit beside an air unit", () => {
    const { sim } = rig();
    spawnWyrm(sim, 5, 5);
    spawnPrey(sim, 5, 5, FLYER);
    const ground = spawnPrey(sim, 6, 5);
    expect(devouredIds(sim.step())).toEqual([ground]);
  });

  it("devours a unit once when two wyrms target it", () => {
    const { sim } = rig();
    spawnWyrm(sim, 4, 5);
    spawnWyrm(sim, 6, 5);
    const prey = spawnPrey(sim, 5, 5);
    expect(devouredIds(sim.step())).toEqual([prey]);
    expect(devouredIds(sim.step())).toEqual([]);
  });

  it("does not devour a unit that stands on the slot of an unit devoured earlier", () => {
    const { sim } = rig(1, undefined, { ...fixtureBehavior, roamRadius: 0 });
    const eater = spawnWyrm(sim, 5, 5);
    const first = spawnPrey(sim, 5, 6);
    const watcher = spawnWyrm(sim, 0, 0);
    expect(devouredIds(sim.step())).toEqual([first]);
    expect(spawnPrey(sim, 11, 11)).toBe(eater);
    expect(spawnPrey(sim, 11, 10)).toBe(first);
    expect(sim.world.store.isAlive(watcher)).toBe(true);
    expect(sim.step()).toEqual([]);
  });

  it("treats a unit as targetable only while alive and a unit", () => {
    const { sim } = rig();
    const unit = spawnPrey(sim, 1, 1);
    const structure = spawnHut(sim, 2, 2);
    expect(isTargetable(sim.world, unit)).toBe(true);
    expect(isTargetable(sim.world, structure)).toBe(false);
    expect(isTargetable(sim.world, 999)).toBe(false);
  });

  it("does not treat a despawned unit as targetable", () => {
    const { sim } = rig();
    const gone = spawnPrey(sim, 1, 1);
    const live = spawnPrey(sim, 3, 3);
    despawnEntity(sim.world, gone);
    sim.world.store.kind[gone] = EntityKind.unit;
    expect(isTargetable(sim.world, gone)).toBe(false);
    expect(isTargetable(sim.world, live)).toBe(true);
  });

  it("fails loudly on an entity whose def has no table entry", () => {
    const { sim } = rig();
    spawnWyrm(sim, 1, 1);
    spawnPrey(sim, 2, 2, OUT_OF_TABLE_DEF);
    expect(() => sim.step()).toThrow(RangeError);
  });
});
