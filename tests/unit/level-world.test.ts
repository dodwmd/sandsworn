import { describe, expect, it } from "vitest";
import { atTicks, expectGolden } from "../golden/golden";
import type { FactionDef, LevelDef } from "../../src/data/schema";
import { createDefLookup, EntityKind } from "../../src/sim/defs";
import { fromInt } from "../../src/sim/fixed";
import { hashWorld } from "../../src/sim/hash";
import { createLevelWorld } from "../../src/sim/levelWorld";
import type { World } from "../../src/sim/world";
import {
  asymmetricLevel,
  asymmetricMap,
  data,
  defs,
  shippedLevel,
  yardIdOf,
} from "./support/levelWorldFixture";
import { beforeStartingBases, withoutWyrms } from "./support/shippedData";

const HOUSES = ["tessarine", "meridian"];
const NOBODY = { player: [], enemy: [] };

function build(factions: readonly string[] = HOUSES, seed = 9, level = asymmetricLevel): World {
  return createLevelWorld(data, level, { seed, factions });
}

function entitiesOf(world: World, owner: number): number[] {
  return [...world.store.alive()].filter((id) => world.store.owner[id] === owner);
}

function slabCount(world: World): number {
  return world.grid.slabs.reduce((sum, flag) => sum + flag, 0);
}

describe("createLevelWorld structures", () => {
  it("spawns the player's own house yard at playerStart", () => {
    const world = build();
    const [id] = entitiesOf(world, 0);
    const yard = defs.structure(yardIdOf("tessarine"));
    expect(entitiesOf(world, 0)).toHaveLength(1);
    expect(world.store.def[id]).toBe(yard?.index);
    expect(world.store.kind[id]).toBe(EntityKind.structure);
    expect(world.store.hp[id]).toBe(yard?.def.hp);
    expect([world.store.x[id], world.store.y[id]]).toEqual([fromInt(3), fromInt(5)]);
  });

  it("spawns the enemy house yard at enemy.start", () => {
    const world = build();
    const [id] = entitiesOf(world, 1);
    expect(entitiesOf(world, 1)).toHaveLength(1);
    expect(world.store.def[id]).toBe(defs.structure(yardIdOf("meridian"))?.index);
    expect([world.store.x[id], world.store.y[id]]).toEqual([fromInt(15), fromInt(9)]);
  });

  it("spawns nothing for an enemy that the init has no player for", () => {
    expect([...build(["meridian"]).store.alive()]).toHaveLength(1);
  });

  it("spawns only the two yards, no wyrms", () => {
    expect([...build().store.alive()]).toHaveLength(2);
  });
});

describe("createLevelWorld terrain and players", () => {
  it("lays exactly the starting slabs", () => {
    const world = build();
    const { grid } = world;
    expect(slabCount(world)).toBe(5 * 4 + 5 * 5);
    expect([grid.slab(2, 4), grid.slab(6, 7), grid.slab(18, 12)]).toEqual([true, true, true]);
    expect([grid.slab(7, 7), grid.slab(13, 8), grid.slab(2, 8)]).toEqual([false, false, false]);
  });

  it("gives every player the level's starting supplies and the AI flag from seat order", () => {
    const rows = build().players.map((p) => [p.id, p.factionId, p.supplies, p.isAI]);
    expect(rows).toEqual([
      [0, "tessarine", 777, false],
      [1, "meridian", 777, true],
    ]);
  });
});

describe("createLevelWorld rejections", () => {
  it("rejects a generated map", () => {
    const generated: LevelDef = {
      ...asymmetricLevel,
      map: { width: 4, height: 4, generator: "dunes", seed: 1 },
    };
    expect(() => build(HOUSES, 1, generated)).toThrow("level 'asymmetric' uses a generated map");
  });

  it("rejects a yard that is not on a slab", () => {
    const level = { ...asymmetricLevel, startingSlabs: [asymmetricLevel.startingSlabs[0]] };
    expect(() => build(HOUSES, 1, level)).toThrow(
      "yard of 'meridian' cannot be placed at 15,9 (noSlab)",
    );
  });

  it("rejects a slab that is off the map", () => {
    const level = { ...asymmetricLevel, startingSlabs: [{ x: 22, y: 4, w: 5, h: 4 }] };
    expect(() => build(HOUSES, 1, level)).toThrow("starting slab 22,4 is off the map");
  });

  it("rejects a slab that is not on rock", () => {
    const tiles = asymmetricMap.tiles.map(() => "sand" as const);
    const level = { ...asymmetricLevel, map: { ...asymmetricMap, tiles } };
    expect(() => build(HOUSES, 1, level)).toThrow("starting slab 2,4 is not on rock");
  });

  it("rejects an unknown faction", () => {
    expect(() => build(["ghosts", "meridian"])).toThrow("unknown faction 'ghosts'");
  });

  it("rejects an enemy house that the level does not name", () => {
    const level = { ...asymmetricLevel, enemy: { ...asymmetricLevel.enemy, faction: "meridian" } };
    expect(() => build(["meridian", "tessarine"], 1, level)).toThrow(
      "level 'asymmetric' enemy is 'meridian' but seat 1 is 'tessarine'",
    );
  });
});

describe("createLevelWorld further rejections and accepts", () => {
  it("rejects overlapping starting slabs", () => {
    const level = {
      ...asymmetricLevel,
      startingSlabs: [...asymmetricLevel.startingSlabs, { x: 6, y: 7, w: 2, h: 2 }],
    };
    expect(() => build(HOUSES, 1, level)).toThrow("starting slab 6,7 overlaps another slab");
  });

  it("rejects a second yard on the first yard's tiles", () => {
    const level = {
      ...asymmetricLevel,
      enemy: { ...asymmetricLevel.enemy, start: { x: 4, y: 6 } },
      startingSlabs: [{ x: 2, y: 4, w: 5, h: 6 }],
    };
    expect(() => build(HOUSES, 1, level)).toThrow(
      "yard of 'meridian' cannot be placed at 4,6 (occupied)",
    );
  });

  it("rejects a house with no yard", () => {
    const meridian = data.factions.get("meridian");
    if (!meridian) throw new Error("meridian missing");
    const yardless = {
      ...data,
      factions: new Map(data.factions).set("meridian", { ...meridian, structures: [] }),
    };
    expect(() =>
      createLevelWorld(yardless, asymmetricLevel, { seed: 1, factions: HOUSES }),
    ).toThrow("faction 'meridian' has no yard");
  });

  it("finds the yard when other structures of the house precede it in the data", () => {
    const yardLast = new Map([...data.structures].reverse());
    const reordered = { ...data, structures: yardLast };
    const world = createLevelWorld(reordered, asymmetricLevel, { seed: 1, factions: HOUSES });
    const reorderedDefs = createDefLookup(reordered);
    const [id] = entitiesOf(world, 1);
    expect([...yardLast.keys()].indexOf("yard")).toBeGreaterThan(0);
    expect(world.store.def[id]).toBe(reorderedDefs.structure(yardIdOf("meridian"))?.index);
  });

  it("spawns the first listed yard-type structure of each house, not the shared yard", () => {
    const yard = data.structures.get("yard");
    if (!yard) throw new Error("yard missing");
    const clone = (id: string): [string, typeof yard] => [id, { ...yard, id }];
    const structures = new Map([
      ...data.structures,
      clone("meridian-yard"),
      clone("meridian-yard-annex"),
      clone("tessarine-yard"),
    ]);
    const houseWith = (id: string, yards: string[]): [string, FactionDef] => {
      const house = data.factions.get(id);
      if (!house) throw new Error(`${id} missing`);
      const rest = house.structures.filter((entry) => entry !== "yard");
      return [id, { ...house, structures: [...rest, ...yards] }];
    };
    const custom = {
      ...data,
      structures,
      factions: new Map([
        ...data.factions,
        houseWith("meridian", ["meridian-yard", "meridian-yard-annex"]),
        houseWith("tessarine", ["tessarine-yard"]),
      ]),
    };
    const world = createLevelWorld(custom, asymmetricLevel, { seed: 1, factions: HOUSES });
    const customDefs = createDefLookup(custom);
    const [player] = entitiesOf(world, 0);
    const [enemy] = entitiesOf(world, 1);
    expect(world.store.def[player]).toBe(customDefs.structure("tessarine-yard")?.index);
    expect(world.store.def[enemy]).toBe(customDefs.structure("meridian-yard")?.index);
  });

  it("rejects the same house in both seats when the level says opposite", () => {
    expect(() => build(["meridian", "meridian"])).toThrow(
      "level 'asymmetric' enemy is 'tessarine' but seat 1 is 'meridian'",
    );
  });

  it("rejects more seats than the level has starts", () => {
    expect(() => build(["meridian", "tessarine", "meridian"])).toThrow(
      "level 'asymmetric' has 2 starts but 3 seats",
    );
  });

  it("accepts a named enemy house when the init has no seat 1", () => {
    const level = { ...asymmetricLevel, enemy: { ...asymmetricLevel.enemy, faction: "meridian" } };
    expect(entitiesOf(build(["tessarine"], 1, level), 0)).toHaveLength(1);
  });

  it("accepts an enemy house named by the level when it holds seat 1", () => {
    const level = { ...asymmetricLevel, enemy: { ...asymmetricLevel.enemy, faction: "meridian" } };
    expect(entitiesOf(build(HOUSES, 1, level), 1)).toHaveLength(1);
  });
});

describe("createLevelWorld determinism", () => {
  it("builds the same world hash for the same inputs and another for another seed", () => {
    expect(hashWorld(build())).toBe(hashWorld(build()));
    expect(hashWorld(build())).not.toBe(hashWorld(build(HOUSES, 10)));
  });

  it("pins the shipped level-01 world hash", () => {
    const world = build(["meridian", "tessarine"], 5, shippedLevel);
    expectGolden("level-world.level-01", atTicks([0], [hashWorld(world)]));
  });

  it("keeps the wyrm-only level-01 world hash when the level declares no starting units or structures", () => {
    const bare = beforeStartingBases({ ...shippedLevel, startingUnits: NOBODY });
    expectGolden(
      "control.level-world.wyrms-only",
      atTicks([0], [hashWorld(build(["meridian", "tessarine"], 5, bare))]),
    );
  });

  it("keeps the pre-wyrm level-01 world hash without wyrms and starting units", () => {
    const bare = beforeStartingBases({
      ...withoutWyrms(shippedLevel),
      startingUnits: NOBODY,
    });
    expectGolden(
      "control.level-world.pre-wyrm",
      atTicks([0], [hashWorld(build(["meridian", "tessarine"], 5, bare))]),
    );
  });
});
