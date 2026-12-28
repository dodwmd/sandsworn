import { describe, expect, it } from "vitest";
import type { LevelDef } from "../../src/data/schema";
import { EntityKind } from "../../src/sim/defs";
import { toInt } from "../../src/sim/fixed";
import { createLevelWorld } from "../../src/sim/levelWorld";
import { updatePower } from "../../src/sim/power";
import type { World } from "../../src/sim/world";
import { asymmetricLevel, data, defs } from "./support/levelWorldFixture";

const HOUSES = ["tessarine", "meridian"];

const equipped: LevelDef = {
  ...asymmetricLevel,
  startingSlabs: [
    { x: 0, y: 3, w: 10, h: 8 },
    { x: 14, y: 8, w: 8, h: 6 },
  ],
  startingStructures: {
    player: [
      { structure: "power", x: 6, y: 5 },
      { structure: "refinery", x: 3, y: 8 },
    ],
    enemy: [{ structure: "power", x: 18, y: 9 }],
  },
};

function build(level: LevelDef = equipped): World {
  return createLevelWorld(data, level, { seed: 3, factions: HOUSES });
}

function structuresOf(world: World, owner: number): string[] {
  const { store } = world;
  return [...store.alive()]
    .filter((id) => store.owner[id] === owner && store.kind[id] === EntityKind.structure)
    .map((id) => defs.structureAt(store.def[id])?.id ?? "?");
}

function originOf(world: World, owner: number, structureId: string): string {
  const { store } = world;
  const id = [...store.alive()].find(
    (each) => store.owner[each] === owner && defs.structureAt(store.def[each])?.id === structureId,
  );
  if (id === undefined) throw new Error(`no ${structureId} for ${String(owner)}`);
  return `${String(toInt(store.x[id]))},${String(toInt(store.y[id]))}`;
}

describe("starting structure spawn", () => {
  it("places each seat's listed structures beside its yard, after the yard", () => {
    const world = build();
    expect(structuresOf(world, 0)).toEqual(["yard", "power", "refinery"]);
    expect(structuresOf(world, 1)).toEqual(["yard", "power"]);
    expect(originOf(world, 0, "refinery")).toBe("3,8");
    expect(originOf(world, 1, "power")).toBe("18,9");
  });

  it("adds nothing when the level lists none", () => {
    const world = build(asymmetricLevel);
    expect(structuresOf(world, 0)).toEqual(["yard"]);
    expect(structuresOf(world, 1)).toEqual(["yard"]);
  });

  it("powers the refinery from the first tick", () => {
    const world = build();
    updatePower(world, defs);
    const seat = world.players[0];
    expect(seat.powerProduced).toBeGreaterThanOrEqual(seat.powerUsed);
    expect(seat.powerProduced).toBeGreaterThan(0);
  });

  it("keeps starting units off the starting structures", () => {
    const world = createLevelWorld(
      data,
      { ...equipped, startingUnits: { player: [{ role: "trooper", count: 12 }], enemy: [] } },
      { seed: 3, factions: HOUSES },
    );
    const { store } = world;
    const blocked = new Set<string>([
      "6,5",
      "7,5",
      "6,6",
      "7,6",
      "3,8",
      "4,8",
      "5,8",
      "3,9",
      "4,9",
      "5,9",
    ]);
    const units = [...store.alive()].filter(
      (id) => store.owner[id] === 0 && store.kind[id] === EntityKind.unit,
    );
    expect(units).toHaveLength(12);
    for (const id of units) {
      expect(blocked.has(`${String(toInt(store.x[id]))},${String(toInt(store.y[id]))}`)).toBe(
        false,
      );
    }
  });

  it("rejects a structure placed off the slab", () => {
    const off: LevelDef = {
      ...asymmetricLevel,
      startingStructures: { player: [{ structure: "power", x: 10, y: 0 }], enemy: [] },
    };
    expect(() => build(off)).toThrow("power of 'tessarine' cannot be placed at 10,0 (noSlab)");
  });

  it("rejects a structure id the data does not define", () => {
    const ghost: LevelDef = {
      ...asymmetricLevel,
      startingStructures: { player: [{ structure: "ghost", x: 6, y: 5 }], enemy: [] },
    };
    expect(() => build(ghost)).toThrow("unknown starting structure 'ghost'");
  });
});
