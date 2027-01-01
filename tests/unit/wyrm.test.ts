import { describe, expect, it } from "vitest";
import { ONE, fromInt, toInt } from "../../src/sim/fixed";
import { hashWorld } from "../../src/sim/hash";
import type { Terrain } from "../../src/sim/terrain";
import type { SimEvent } from "../../src/sim/world";
import {
  SIZE,
  WYRM,
  fixtureBehavior,
  rig,
  setPeak,
  spawnPrey,
  spawnWyrm,
  tilesWith,
  type Rig,
} from "./support/wyrmFixture";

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

function devouredCount(events: readonly SimEvent[]): number {
  return events.filter((event) => event.type === "unitDevoured").length;
}

function clusteredRig(devourCooldown: number, preyCount: number): Rig {
  const result = rig(1, undefined, { ...fixtureBehavior, devourCooldown, roamRadius: 0 });
  spawnWyrm(result.sim, 5, 5);
  for (let i = 0; i < preyCount; i++) spawnPrey(result.sim, 5, 6);
  return result;
}

function devourTicks(result: Rig, ticks: number): number[] {
  const seen: number[] = [];
  for (let tick = 0; tick < ticks; tick++) {
    if (devouredCount(result.sim.step()) > 0) seen.push(tick);
  }
  return seen;
}

describe("wyrm devour cooldown", () => {
  it("devours once from a clustered group, then submerges whatever the cooldown", () => {
    expect(devourTicks(clusteredRig(10, 8), 40)).toEqual([0]);
  });

  it("devours once from a clustered group even when the cooldown is one tick", () => {
    expect(devourTicks(clusteredRig(1, 5), 5)).toEqual([0]);
  });

  it("does not spend the cooldown when nothing is devoured", () => {
    const { sim } = rig(1, undefined, { ...fixtureBehavior, devourCooldown: 10, roamRadius: 0 });
    spawnWyrm(sim, 5, 5);
    for (let i = 0; i < 5; i++) sim.step();
    spawnPrey(sim, 5, 6);
    expect(devouredCount(sim.step())).toBe(1);
  });

  it("keeps the cooldown per wyrm: a resurfaced wyrm waits while a fresh one devours", () => {
    const cooldown = 10;
    const { sim } = rig(1, undefined, {
      ...fixtureBehavior,
      roamRadius: 0,
      devourCooldown: cooldown,
    });
    spawnWyrm(sim, 2, 2);
    spawnPrey(sim, 2, 3);
    expect(devouredCount(sim.step())).toBe(1);
    for (let tick = 1; tick < fixtureBehavior.submergeTicks; tick++) sim.step();
    sim.step();
    spawnPrey(sim, 11, 10);
    spawnWyrm(sim, 0, 11);
    spawnPrey(sim, 0, 10);
    const devourTickList: number[] = [];
    for (let tick = 0; tick < cooldown + 2; tick++) {
      if (devouredCount(sim.step()) > 0) devourTickList.push(tick);
    }
    expect(devourTickList).toEqual([0, cooldown - 1]);
  });

  it("keeps hunting while the cooldown runs after it resurfaces", () => {
    const { sim, vibration } = clusteredRig(10, 3);
    for (let tick = 0; tick <= fixtureBehavior.submergeTicks; tick++) sim.step();
    const [wyrm] = [...sim.world.store.alive()].filter((id) => sim.world.store.def[id] === WYRM);
    vibration.emit(8, 11, 100);
    const before = sim.world.store.x[wyrm];
    sim.step();
    expect(sim.world.store.x[wyrm]).toBeLessThan(before);
  });
});
