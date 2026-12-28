import { describe, expect, it } from "vitest";
import type { LevelDef } from "../../src/data/schema";
import { EntityKind } from "../../src/sim/defs";
import { toInt } from "../../src/sim/fixed";
import { hashWorld } from "../../src/sim/hash";
import { createLevelWorld } from "../../src/sim/levelWorld";
import type { World } from "../../src/sim/world";
import { asymmetricLevel, data, defs } from "./support/levelWorldFixture";

const HOUSES = ["tessarine", "meridian"];
const SIDE = [
  { role: "harvester", count: 2 },
  { role: "trooper", count: 4 },
] as const;

const armed: LevelDef = {
  ...asymmetricLevel,
  startingUnits: { player: [...SIDE], enemy: [...SIDE] },
};

function build(level: LevelDef = armed, factions: readonly string[] = HOUSES): World {
  return createLevelWorld(data, level, { seed: 3, factions });
}

function unitsOf(world: World, owner: number): number[] {
  const { store } = world;
  return [...store.alive()].filter(
    (id) => store.owner[id] === owner && store.kind[id] === EntityKind.unit,
  );
}

function tileOf(world: World, id: number): string {
  return `${String(toInt(world.store.x[id]))},${String(toInt(world.store.y[id]))}`;
}

function structureTiles(world: World): Set<string> {
  const tiles = new Set<string>();
  for (const id of world.store.alive()) {
    const footprint = defs.structureAt(world.store.def[id])?.footprint;
    if (world.store.kind[id] !== EntityKind.structure || !footprint) continue;
    for (let dy = 0; dy < footprint.h; dy++) {
      for (let dx = 0; dx < footprint.w; dx++) {
        tiles.add(
          `${String(toInt(world.store.x[id]) + dx)},${String(toInt(world.store.y[id]) + dy)}`,
        );
      }
    }
  }
  return tiles;
}

describe("starting unit spawn", () => {
  it("gives each seat its own house's defs for the roles, in entry order", () => {
    const world = build();
    for (const owner of [0, 1]) {
      const kinds = unitsOf(world, owner).map((id) => defs.unitAt(world.store.def[id])?.id);
      expect(kinds).toEqual([
        "harvester",
        "harvester",
        "infantry",
        "infantry",
        "infantry",
        "infantry",
      ]);
    }
  });

  it("spawns the seats after the yards, player first", () => {
    const world = build();
    const owners = [...world.store.alive()].map((id) => world.store.owner[id]);
    expect(owners).toEqual([0, 1, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1]);
  });

  it("gives both houses equal totals at full health", () => {
    const world = build();
    expect(unitsOf(world, 0)).toHaveLength(6);
    expect(unitsOf(world, 1)).toHaveLength(6);
    const first = unitsOf(world, 0)[0];
    const [enemyFirst] = unitsOf(world, 1);
    expect(world.store.hp[first]).toBe(300);
    expect(world.store.hp[enemyFirst]).toBe(540);
  });

  it("places every unit on its own free tile inside the map and off the structures", () => {
    const world = build();
    const units = [...unitsOf(world, 0), ...unitsOf(world, 1)];
    const tiles = units.map((id) => tileOf(world, id));
    const blocked = structureTiles(world);
    expect(new Set(tiles).size).toBe(units.length);
    for (const tile of tiles) expect(blocked.has(tile)).toBe(false);
    for (const id of units) {
      expect(world.grid.inBounds(toInt(world.store.x[id]), toInt(world.store.y[id]))).toBe(true);
    }
  });

  it("keeps each side beside its own yard", () => {
    const world = build();
    const near = (id: number, at: { x: number; y: number }): boolean =>
      Math.abs(toInt(world.store.x[id]) - (at.x + 1)) <= 3 &&
      Math.abs(toInt(world.store.y[id]) - (at.y + 1)) <= 3;
    expect(unitsOf(world, 0).every((id) => near(id, armed.playerStart))).toBe(true);
    expect(unitsOf(world, 1).every((id) => near(id, armed.enemy.start))).toBe(true);
  });

  it("is identical across runs", () => {
    expect(hashWorld(build())).toBe(hashWorld(build()));
  });

  it("spawns only for the seats the init has", () => {
    const world = build(armed, ["tessarine"]);
    expect(unitsOf(world, 0)).toHaveLength(6);
    expect(unitsOf(world, 1)).toHaveLength(0);
  });

  it("resolves an explicit unit id", () => {
    const level = {
      ...armed,
      startingUnits: { player: [{ unit: "scout-buggy", count: 1 }], enemy: [] },
    };
    const world = build(level);
    expect(unitsOf(world, 0).map((id) => defs.unitAt(world.store.def[id])?.id)).toEqual([
      "scout-buggy",
    ]);
  });

  it("spawns the enemy seat's own list, not the player's", () => {
    const level = {
      ...armed,
      startingUnits: {
        player: [{ role: "harvester", count: 1 }],
        enemy: [
          { role: "harvester", count: 2 },
          { role: "trooper", count: 1 },
        ],
      },
    } satisfies LevelDef;
    const world = build(level);
    const idsOf = (owner: number): (string | undefined)[] =>
      unitsOf(world, owner).map((id) => defs.unitAt(world.store.def[id])?.id);
    expect(idsOf(0)).toEqual(["harvester"]);
    expect(idsOf(1)).toEqual(["harvester", "harvester", "infantry"]);
  });

  it("throws when an explicit unit is not fielded by the house", () => {
    const level = {
      ...armed,
      startingUnits: { player: [{ unit: "meridian-bulwark-tank", count: 1 }], enemy: [] },
    };
    expect(() => build(level)).toThrow(
      "faction 'tessarine' cannot field starting unit 'meridian-bulwark-tank'",
    );
  });

  it("throws when the house has no unit for a role", () => {
    const meridian = data.factions.get("meridian");
    if (!meridian) throw new Error("meridian missing");
    const noInfantry = {
      ...data,
      factions: new Map(data.factions).set("meridian", {
        ...meridian,
        units: meridian.units.filter((id) => data.units.get(id)?.class !== "infantry"),
      }),
    };
    expect(() => createLevelWorld(noInfantry, armed, { seed: 3, factions: HOUSES })).toThrow(
      "faction 'meridian' cannot field starting role 'trooper'",
    );
  });

  it("throws a clear error when no free tile is left", () => {
    const full: LevelDef = {
      ...armed,
      map: { width: 3, height: 3, tiles: Array.from({ length: 9 }, () => "rock" as const) },
      playerStart: { x: 0, y: 0 },
      startingSlabs: [{ x: 0, y: 0, w: 3, h: 3 }],
    };
    expect(() => build(full, ["tessarine"])).toThrow(
      "no free tile for starting unit 'harvester' of seat 0 near 0,0",
    );
  });

  it("starts the shipped level with 2 harvesters and 4 troopers per side", () => {
    const shipped = data.levels.get("level-01");
    if (!shipped) throw new Error("level-01 missing");
    const world = createLevelWorld(data, shipped, { seed: 1, factions: ["meridian", "tessarine"] });
    for (const owner of [0, 1]) {
      const ids = unitsOf(world, owner).map((id) => defs.unitAt(world.store.def[id])?.id);
      expect(ids.filter((id) => id === "harvester")).toHaveLength(2);
      expect(ids.filter((id) => id === "infantry")).toHaveLength(4);
    }
  });
});
