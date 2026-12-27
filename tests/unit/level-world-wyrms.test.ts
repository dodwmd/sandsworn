import { describe, expect, it } from "vitest";
import type { GameData } from "../../src/data/loader";
import type { LevelDef } from "../../src/data/schema";
import { EntityKind } from "../../src/sim/defs";
import { fromInt } from "../../src/sim/fixed";
import { hashWorld } from "../../src/sim/hash";
import { createLevelWorld } from "../../src/sim/levelWorld";
import type { World } from "../../src/sim/world";
import { createSimFromLevel } from "../../src/worker/simFactory";
import {
  asymmetricLevel,
  asymmetricMap,
  data,
  defs,
  shippedLevel,
} from "./support/levelWorldFixture";

const HOUSES = ["tessarine", "meridian"];
const SPAWN = [
  { x: 4, y: 12 },
  { x: 8, y: 13 },
  { x: 12, y: 12 },
  { x: 20, y: 14 },
];

function sandAt(spawn: readonly { x: number; y: number }[]): LevelDef["map"] {
  const { width, height, tiles } = asymmetricMap;
  const onSpawn = new Set(spawn.map((p) => p.y * width + p.x));
  return { width, height, tiles: tiles.map((t, i) => (onSpawn.has(i) ? "sand" : t)) };
}

function withWyrms(count: number, spawn = SPAWN): LevelDef {
  const wyrms = { ...asymmetricLevel.wyrms, count, spawn };
  return { ...asymmetricLevel, map: sandAt(spawn), wyrms };
}

function build(level: LevelDef, seed = 9): World {
  return createLevelWorld(data, level, { seed, factions: HOUSES });
}

function withoutWormUnits(): GameData {
  const units = new Map([...data.units].filter(([, unit]) => unit.class !== "worm"));
  return { ...data, units };
}

function wyrmsOf(world: World): number[] {
  return [...world.store.alive()].filter((id) => world.store.owner[id] === -1);
}

function key(x: number, y: number): string {
  return `${String(x)},${String(y)}`;
}

function tilesOf(world: World): string[] {
  return wyrmsOf(world).map((id) => key(world.store.x[id], world.store.y[id]));
}

function fixedKeys(points: readonly { x: number; y: number }[]): string[] {
  return points.map((p) => key(fromInt(p.x), fromInt(p.y)));
}

describe("createLevelWorld wyrms", () => {
  it("spawns count sandwyrms owned by nobody with full hp", () => {
    const world = build(withWyrms(2));
    const sandwyrm = defs.unit("sandwyrm");
    expect(wyrmsOf(world)).toHaveLength(2);
    for (const id of wyrmsOf(world)) {
      expect(world.store.def[id]).toBe(sandwyrm?.index);
      expect(world.store.kind[id]).toBe(EntityKind.unit);
      expect(world.store.hp[id]).toBe(sandwyrm?.def.hp);
    }
  });

  it("places each wyrm on a distinct spawn point", () => {
    const tiles = tilesOf(build(withWyrms(3)));
    expect(new Set(tiles).size).toBe(3);
    for (const tile of tiles) expect(fixedKeys(SPAWN)).toContain(tile);
  });

  it("spawns nothing when count is zero and leaves the rng untouched", () => {
    const quiet = build(withWyrms(0));
    expect(wyrmsOf(quiet)).toHaveLength(0);
    expect(quiet.rngState).toBe(build(asymmetricLevel).rngState);
  });

  it("uses every spawn point when count equals the list length", () => {
    expect(new Set(tilesOf(build(withWyrms(4))))).toEqual(new Set(fixedKeys(SPAWN)));
  });

  it("picks the same points for the same seed", () => {
    expect(tilesOf(build(withWyrms(2)))).toEqual(tilesOf(build(withWyrms(2))));
    expect(hashWorld(build(withWyrms(2)))).toBe(hashWorld(build(withWyrms(2))));
  });

  it("picks different points for some other seed", () => {
    const picks = new Set(
      Array.from({ length: 12 }, (_, seed) => tilesOf(build(withWyrms(2), seed)).join("|")),
    );
    expect(picks.size).toBeGreaterThan(1);
  });

  it("rejects a level asking for more wyrms than it has spawn points", () => {
    expect(() => build(withWyrms(5))).toThrow(/5 wyrms but 4 spawn points/);
  });

  it("rejects a level that has wyrms but no worm unit is defined", () => {
    expect(() =>
      createLevelWorld(withoutWormUnits(), withWyrms(1), { seed: 9, factions: HOUSES }),
    ).toThrow("no worm unit is defined");
  });

  it("spawns the first worm unit in data order when several are defined", () => {
    const first = [...data.units.values()].find((unit) => unit.class === "worm");
    if (first === undefined) throw new Error("shipped data has no worm unit");
    const second = { ...first, id: "second-worm", hp: first.hp + 1 };
    const both = { ...data, units: new Map([...data.units, [second.id, second]]) };
    const world = createLevelWorld(both, withWyrms(1), { seed: 9, factions: HOUSES });
    const [id] = wyrmsOf(world);
    expect(world.store.def[id]).toBe(defs.unit(first.id)?.index);
    expect(world.store.hp[id]).toBe(first.hp);
  });

  it("needs no worm unit when the level has no wyrms", () => {
    const world = createLevelWorld(withoutWormUnits(), withWyrms(0, []), {
      seed: 9,
      factions: HOUSES,
    });
    expect(wyrmsOf(world)).toHaveLength(0);
  });
});

describe("shipped level-01 wyrms through createSimFromLevel", () => {
  it("creates two wyrms on its listed spawn points", () => {
    const sim = createSimFromLevel(
      { type: "init", level: shippedLevel.id, factions: ["meridian", "tessarine"], seed: 5 },
      shippedLevel,
    );
    const tiles = tilesOf(sim.world);
    expect(tiles).toHaveLength(2);
    for (const tile of tiles) expect(fixedKeys(shippedLevel.wyrms.spawn)).toContain(tile);
  });
});
