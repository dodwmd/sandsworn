import { describe, expect, it } from "vitest";
import { toInt } from "../../src/sim/fixed";
import { hashWorld } from "../../src/sim/hash";
import { despawnEntity, type SimEvent } from "../../src/sim/world";
import {
  WYRM,
  fixtureBehavior,
  rig,
  spawnHut,
  spawnPrey,
  spawnWyrm,
  tilesWith,
  type Rig,
} from "./support/wyrmFixture";

const SUBMERGE = fixtureBehavior.submergeTicks;

function wyrmTiles(result: Rig): [number, number][] {
  const { store } = result.sim.world;
  return [...store.alive()]
    .filter((id) => store.def[id] === WYRM)
    .map((id) => [toInt(store.x[id]), toInt(store.y[id])]);
}

function devoured(events: readonly SimEvent[]): number {
  return events.filter((event) => event.type === "unitDevoured").length;
}

function devourAt55(options: { rocks?: readonly (readonly [number, number])[] } = {}): Rig {
  const result = rig(1, tilesWith(options.rocks ?? []), { ...fixtureBehavior, roamRadius: 0 });
  spawnWyrm(result.sim, 5, 5);
  spawnPrey(result.sim, 5, 6);
  return result;
}

function stepAfterDevour(result: Rig, ticks: number): void {
  result.sim.step();
  for (let i = 0; i < ticks; i++) result.sim.step();
}

describe("a wyrm that devours submerges", () => {
  it("leaves the world and the snapshot the tick it devours", () => {
    const result = devourAt55();
    expect(devoured(result.sim.step())).toBe(1);
    expect(wyrmTiles(result)).toEqual([]);
    expect(result.sim.snapshot().alive.every((flag) => flag === 0)).toBe(true);
  });

  it("stays away for exactly the submerge ticks and resurfaces on the tick after", () => {
    const result = devourAt55();
    result.sim.step();
    for (let tick = 1; tick < SUBMERGE; tick++) {
      result.sim.step();
      expect(wyrmTiles(result)).toEqual([]);
    }
    result.sim.step();
    expect(wyrmTiles(result)).toHaveLength(1);
  });

  it("resurfaces on the sand tile farthest from where it devoured", () => {
    const result = devourAt55();
    stepAfterDevour(result, SUBMERGE);
    expect(wyrmTiles(result)).toEqual([[11, 11]]);
  });

  it("breaks a distance tie on the lowest tile index", () => {
    const result = devourAt55({ rocks: [[11, 11]] });
    stepAfterDevour(result, SUBMERGE);
    expect(wyrmTiles(result)).toEqual([[11, 0]]);
  });

  it("skips rock and slab tiles", () => {
    const result = devourAt55({ rocks: [[11, 11]] });
    result.sim.world.grid.setSlab(11, 0, true);
    stepAfterDevour(result, SUBMERGE);
    expect(wyrmTiles(result)).toEqual([[11, 10]]);
  });

  it("keeps the minimum distance from every player structure", () => {
    const result = rig(1, undefined, {
      ...fixtureBehavior,
      roamRadius: 0,
      respawnMinPlayerDistance: 3,
    });
    spawnWyrm(result.sim, 5, 5);
    spawnPrey(result.sim, 5, 6);
    spawnHut(result.sim, 11, 11);
    stepAfterDevour(result, SUBMERGE);
    expect(wyrmTiles(result)).toEqual([[11, 0]]);
  });

  it("accepts a tile exactly at the minimum distance from a structure", () => {
    const result = rig(1, undefined, {
      ...fixtureBehavior,
      roamRadius: 0,
      respawnMinPlayerDistance: 6,
    });
    spawnWyrm(result.sim, 5, 5);
    spawnPrey(result.sim, 5, 6);
    spawnHut(result.sim, 5, 5);
    stepAfterDevour(result, SUBMERGE);
    expect(wyrmTiles(result)).toEqual([[11, 11]]);
  });

  it("is not kept away by player units, only by player structures", () => {
    const result = rig(1, undefined, {
      ...fixtureBehavior,
      roamRadius: 0,
      respawnMinPlayerDistance: 3,
    });
    spawnWyrm(result.sim, 5, 5);
    spawnPrey(result.sim, 5, 6);
    spawnPrey(result.sim, 11, 11);
    stepAfterDevour(result, SUBMERGE);
    expect(wyrmTiles(result)).toEqual([[11, 11]]);
  });

  it("ranks tiles by straight-line distance, not by the sum of the axis gaps", () => {
    const sandOnly = [
      [5, 6],
      [11, 5],
      [9, 9],
    ];
    const rocks = Array.from({ length: 144 }, (_, tile): [number, number] => [
      tile % 12,
      Math.floor(tile / 12),
    ]).filter(([x, y]) => !sandOnly.some(([sx, sy]) => sx === x && sy === y));
    const result = devourAt55({ rocks });
    stepAfterDevour(result, SUBMERGE);
    expect(wyrmTiles(result)).toEqual([[11, 5]]);
  });

  it("brings the wyrm back as the same wild wyrm with the hit points it submerged with", () => {
    const result = devourAt55();
    result.sim.world.store.hp[0] = 7;
    stepAfterDevour(result, SUBMERGE);
    const { store } = result.sim.world;
    const [wyrm] = [...store.alive()].filter((id) => store.def[id] === WYRM);
    expect([store.owner[wyrm], store.hp[wyrm]]).toEqual([-1, 7]);
  });

  it("measures the far side from where it submerged, off the map diagonal", () => {
    const result = rig(1, undefined, { ...fixtureBehavior, roamRadius: 0 });
    spawnWyrm(result.sim, 3, 8);
    spawnPrey(result.sim, 3, 9);
    stepAfterDevour(result, SUBMERGE);
    expect(wyrmTiles(result)).toEqual([[11, 0]]);
  });

  it("stays submerged while the entity store is full and resurfaces once there is room", () => {
    const result = devourAt55();
    result.sim.step();
    const { store } = result.sim.world;
    const huts: number[] = [];
    while (store.hasRoom()) huts.push(spawnHut(result.sim, 0, 0));
    for (let tick = 1; tick <= SUBMERGE + 3; tick++) result.sim.step();
    expect(wyrmTiles(result)).toEqual([]);
    expect(result.sim.world.submerged).toHaveLength(1);
    despawnEntity(result.sim.world, huts[0]);
    result.sim.step();
    expect(wyrmTiles(result)).toEqual([[11, 11]]);
    expect(result.sim.world.submerged).toEqual([]);
  });

  it("takes no roam step on the tick it submerges", () => {
    const result = devourAt55();
    const before = result.sim.world.rngState;
    result.sim.step();
    expect(result.sim.world.rngState).toBe(before);
  });

  it("resurfaces where it submerged when no tile is far enough from a structure", () => {
    const result = rig(1, undefined, {
      ...fixtureBehavior,
      roamRadius: 0,
      respawnMinPlayerDistance: 7,
    });
    spawnWyrm(result.sim, 5, 5);
    spawnPrey(result.sim, 5, 6);
    spawnHut(result.sim, 5, 5);
    stepAfterDevour(result, SUBMERGE);
    expect(wyrmTiles(result)).toEqual([[5, 5]]);
  });

  it("does not eat a clustered group: one devour, then nothing near the new tile", () => {
    const result = rig(1, undefined, { ...fixtureBehavior, roamRadius: 0, devourCooldown: 1 });
    spawnWyrm(result.sim, 5, 5);
    for (let i = 0; i < 8; i++) spawnPrey(result.sim, 5, 6);
    let eaten = 0;
    for (let tick = 0; tick < 40; tick++) eaten += devoured(result.sim.step());
    expect(eaten).toBe(1);
  });

  it("waits the devour cooldown after resurfacing before it devours again", () => {
    const cooldown = 4;
    const result = rig(1, undefined, {
      ...fixtureBehavior,
      roamRadius: 0,
      devourCooldown: cooldown,
    });
    spawnWyrm(result.sim, 5, 5);
    spawnPrey(result.sim, 5, 6);
    spawnPrey(result.sim, 11, 10);
    expect(devoured(result.sim.step())).toBe(1);
    for (let tick = 1; tick < SUBMERGE; tick++) result.sim.step();
    expect(devoured(result.sim.step())).toBe(0);
    for (let tick = 1; tick < cooldown; tick++) expect(devoured(result.sim.step())).toBe(0);
    expect(devoured(result.sim.step())).toBe(1);
  });

  it("submerges each wyrm on its own timer", () => {
    const result = rig(1, undefined, { ...fixtureBehavior, roamRadius: 0 });
    spawnWyrm(result.sim, 2, 2);
    spawnPrey(result.sim, 2, 3);
    result.sim.step();
    spawnWyrm(result.sim, 9, 9);
    spawnPrey(result.sim, 9, 8);
    result.sim.step();
    expect(wyrmTiles(result)).toEqual([]);
    for (let tick = 2; tick <= SUBMERGE; tick++) result.sim.step();
    expect(wyrmTiles(result)).toEqual([[11, 11]]);
    result.sim.step();
    expect(wyrmTiles(result)).toHaveLength(2);
  });

  it("is deterministic and hashes the pending resurfacing", () => {
    const hashes = (): string[] => {
      const result = devourAt55();
      return Array.from({ length: 12 }, () => {
        result.sim.step();
        return hashWorld(result.sim.world);
      });
    };
    expect(hashes()).toEqual(hashes());
    const pending = devourAt55();
    pending.sim.step();
    const cleared = devourAt55();
    cleared.sim.step();
    cleared.sim.world.submerged.length = 0;
    expect(hashWorld(pending.sim.world)).not.toBe(hashWorld(cleared.sim.world));
  });
});
