import { describe, expect, it } from "vitest";
import { ONE, fromInt, toInt } from "../../src/sim/fixed";
import { hashWorld } from "../../src/sim/hash";
import type { Terrain } from "../../src/sim/terrain";
import type { SimEvent } from "../../src/sim/world";
import { isTargetable } from "../../src/sim/wyrmPrey";
import {
  OUT_OF_TABLE_DEF,
  SIZE,
  rig,
  setPeak,
  spawnHut,
  spawnPrey,
  spawnWyrm,
  tilesWith,
} from "./support/wyrmFixture";

function devouredIds(events: readonly SimEvent[]): number[] {
  return events.flatMap((event) => (event.type === "unitDevoured" ? [event.id] : []));
}

describe("wyrm roaming", () => {
  it("wanders over sand, stays off rock, and consumes only sim PRNG state", () => {
    const rocks = [2, 3, 4, 5, 6, 7, 8].flatMap((x) => [[x, 4] as const, [x, 8] as const]);
    const { sim } = rig(3, tilesWith(rocks));
    const id = spawnWyrm(sim, 5, 6);
    const seenTiles = new Set<string>();
    for (let i = 0; i < 400; i++) {
      sim.step();
      const { grid, store } = sim.world;
      const tile = [toInt(store.x[id]), toInt(store.y[id])] as const;
      expect(grid.terrain(tile[0], tile[1])).toBe("sand");
      seenTiles.add(tile.join(","));
    }
    expect(seenTiles.size).toBeGreaterThan(3);
    expect(sim.world.rngState).not.toBe(3);
  });

  it("never enters a slab tile", () => {
    const { sim } = rig(5);
    for (let x = 0; x < SIZE; x++) if (x !== 6) sim.world.grid.setSlab(x, 6, true);
    const id = spawnWyrm(sim, 6, 6);
    for (let i = 0; i < 200; i++) {
      sim.step();
      const { grid, store } = sim.world;
      expect(grid.slab(toInt(store.x[id]), toInt(store.y[id]))).toBe(false);
    }
  });

  it("stays put when every neighbouring tile is rock", () => {
    const rocks = [
      [4, 5],
      [6, 5],
      [5, 4],
      [5, 6],
      [4, 4],
      [6, 4],
      [4, 6],
      [6, 6],
    ] as const;
    const { sim } = rig(2, tilesWith(rocks));
    const id = spawnWyrm(sim, 5, 5);
    for (let i = 0; i < 50; i++) sim.step();
    expect([toInt(sim.world.store.x[id]), toInt(sim.world.store.y[id])]).toEqual([5, 5]);
  });
});

describe("wyrm with nowhere to roam", () => {
  it("stays still and idle when no sand goal can be found", () => {
    const tiles = tilesWith([]).map((): Terrain => "rock");
    tiles[5 * SIZE + 5] = "sand";
    const { sim } = rig(2, tiles);
    const id = spawnWyrm(sim, 5, 5);
    for (let i = 0; i < 20; i++) sim.step();
    expect([sim.world.store.x[id], sim.world.store.y[id]]).toEqual([fromInt(5), fromInt(5)]);
  });
});

describe("wyrm hunting", () => {
  it("moves toward the strongest vibration peak at hunt speed", () => {
    const { sim, vibration } = rig(1);
    const id = spawnWyrm(sim, 2, 6);
    vibration.emit(9, 6, 100);
    vibration.emit(2, 0, 40);
    sim.step();
    expect(sim.world.store.x[id]).toBe(fromInt(2) + ONE);
    expect(sim.world.store.y[id]).toBe(fromInt(6));
    for (let i = 0; i < 10; i++) sim.step();
    expect([sim.world.store.x[id], sim.world.store.y[id]]).toEqual([fromInt(9), fromInt(6)]);
  });

  it("moves along x first, then y, and can go up", () => {
    const { sim, vibration } = rig(1);
    const id = spawnWyrm(sim, 6, 6);
    vibration.emit(7, 5, 100);
    sim.step();
    expect([sim.world.store.x[id], sim.world.store.y[id]]).toEqual([fromInt(7), fromInt(6)]);
    sim.step();
    expect([sim.world.store.x[id], sim.world.store.y[id]]).toEqual([fromInt(7), fromInt(5)]);
  });

  it("goes to the first peak in grid order when two peaks tie", () => {
    const { sim, vibration } = rig(1);
    const id = spawnWyrm(sim, 6, 6);
    vibration.emit(2, 10, 50);
    vibration.emit(9, 2, 50);
    sim.step();
    expect(sim.world.store.x[id]).toBe(fromInt(7));
  });

  it("does not cross rock while hunting", () => {
    const wall = Array.from({ length: SIZE }, (_, y) => [6, y] as const);
    const { sim, vibration } = rig(1, tilesWith(wall));
    const id = spawnWyrm(sim, 2, 6);
    vibration.emit(9, 6, 100);
    for (let i = 0; i < 30; i++) sim.step();
    expect(toInt(sim.world.store.x[id])).toBeLessThan(6);
  });

  it("hunts a peak of value one", () => {
    const { sim, vibration } = rig(1);
    const id = spawnWyrm(sim, 2, 6);
    setPeak(vibration, 4, 6, 1);
    const seed = sim.world.rngState;
    sim.step();
    expect(sim.world.store.x[id]).toBe(fromInt(3));
    expect(sim.world.rngState).toBe(seed);
  });

  it("ignores a peak beyond its hunt range and keeps roaming", () => {
    const { sim, vibration } = rig(1);
    const id = spawnWyrm(sim, 2, 6);
    setPeak(vibration, 7, 6, 200);
    const seed = sim.world.rngState;
    sim.step();
    expect(sim.world.rngState).not.toBe(seed);
    expect(Math.abs(sim.world.store.x[id] - fromInt(2))).toBeLessThanOrEqual(ONE / 2);
  });

  it("hunts a peak exactly at its hunt range", () => {
    const { sim, vibration } = rig(1);
    const id = spawnWyrm(sim, 2, 6);
    setPeak(vibration, 6, 6, 5);
    sim.step();
    expect(sim.world.store.x[id]).toBe(fromInt(3));
  });

  it("prefers a near weak peak over a far strong one", () => {
    const { sim, vibration } = rig(1);
    const id = spawnWyrm(sim, 6, 6);
    setPeak(vibration, 6, 2, 3);
    setPeak(vibration, 6, 11, 250);
    sim.step();
    sim.step();
    expect([sim.world.store.x[id], sim.world.store.y[id]]).toEqual([fromInt(6), fromInt(4)]);
  });

  it("roams again once the vibration is gone", () => {
    const { sim, vibration } = rig(4);
    const id = spawnWyrm(sim, 6, 6);
    vibration.emit(6, 6, 2);
    sim.step();
    vibration.decay();
    vibration.decay();
    const before = sim.world.rngState;
    sim.step();
    expect(sim.world.rngState).not.toBe(before);
    expect(sim.world.store.isAlive(id)).toBe(true);
  });
});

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

  it("uses the tile a unit is standing in when it is part way across", () => {
    const { sim } = rig(1, tilesWith([[6, 5]]));
    spawnWyrm(sim, 5, 5);
    const prey = spawnPrey(sim, 6, 5);
    sim.world.store.x[prey] = fromInt(6) + ONE - 1;
    expect(devouredIds(sim.step())).toEqual([]);
  });

  it("ignores structures, other wyrms and neutral wyrm kin", () => {
    const { sim } = rig();
    spawnWyrm(sim, 5, 5);
    const other = spawnWyrm(sim, 6, 5);
    const hut = spawnHut(sim, 5, 6);
    expect(devouredIds(sim.step())).toEqual([]);
    expect(sim.world.store.isAlive(other) && sim.world.store.isAlive(hut)).toBe(true);
  });

  it("devours a unit once when two wyrms target it", () => {
    const { sim } = rig();
    spawnWyrm(sim, 4, 5);
    spawnWyrm(sim, 6, 5);
    const prey = spawnPrey(sim, 5, 5);
    expect(devouredIds(sim.step())).toEqual([prey]);
    expect(devouredIds(sim.step())).toEqual([]);
  });

  it("does not devour a unit that stands on a reused slot after the original died", () => {
    const { sim } = rig();
    spawnWyrm(sim, 5, 5);
    const first = spawnPrey(sim, 5, 6);
    sim.step();
    const second = spawnPrey(sim, 11, 11);
    expect(second).toBe(first);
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

  it("fails loudly on an entity whose def has no table entry", () => {
    const { sim } = rig();
    spawnWyrm(sim, 1, 1);
    spawnPrey(sim, 2, 2, OUT_OF_TABLE_DEF);
    expect(() => sim.step()).toThrow(RangeError);
  });
});

describe("wyrm determinism", () => {
  function run(seed: number): string {
    const { sim, vibration } = rig(
      seed,
      tilesWith([
        [3, 3],
        [8, 8],
      ]),
    );
    spawnWyrm(sim, 5, 5);
    spawnWyrm(sim, 9, 2);
    spawnPrey(sim, 1, 1);
    for (let i = 0; i < 300; i++) {
      if (i === 100) vibration.emit(10, 10, 80);
      sim.step();
    }
    return hashWorld(sim.world);
  }

  it("gives the same state hash for the same seed", () => {
    expect(run(9)).toBe(run(9));
  });

  it("gives a different state hash for a different seed", () => {
    expect(run(9)).not.toBe(run(10));
  });
});
