import { describe, expect, it } from "vitest";
import { EntityKind } from "../../src/sim/defs";
import { fromInt } from "../../src/sim/fixed";
import { trySpawnStructure } from "../../src/sim/structureSpawn";
import { createWorld, ENTITY_CAPACITY, spawnEntity, type World } from "../../src/sim/world";
import { defs } from "./support/levelWorldFixture";

const ANY_UNIT_DEF = 0;

const OWNER = 1;
const players = [
  { id: 0, factionId: "meridian", supplies: 0, powerProduced: 0, powerUsed: 0, isAI: false },
  { id: 1, factionId: "tessarine", supplies: 0, powerProduced: 0, powerUsed: 0, isAI: true },
];

function slabbedWorld(): World {
  const world = createWorld({ width: 12, height: 10, seed: 1, players });
  for (let y = 2; y < 7; y++) {
    for (let x = 3; x < 9; x++) world.grid.setSlab(x, y, true);
  }
  return world;
}

function spawnAt(world: World, x: number, y: number): ReturnType<typeof trySpawnStructure> {
  const entry = defs.structure("yard");
  if (!entry) throw new Error("yard missing");
  return trySpawnStructure(world, defs, { entry, tile: { x, y }, owner: OWNER, hp: 123 });
}

describe("trySpawnStructure", () => {
  it("spawns a structure of the entry's def at the tile with the given owner and hp", () => {
    const world = slabbedWorld();
    expect(spawnAt(world, 4, 3)).toEqual({ ok: true });
    const [id] = [...world.store.alive()];
    expect([world.store.def[id], world.store.kind[id], world.store.owner[id]]).toEqual([
      defs.structure("yard")?.index,
      EntityKind.structure,
      OWNER,
    ]);
    expect([world.store.x[id], world.store.y[id], world.store.hp[id]]).toEqual([
      fromInt(4),
      fromInt(3),
      123,
    ]);
  });

  it("reports a footprint that leaves the slab", () => {
    expect(spawnAt(slabbedWorld(), 7, 3)).toMatchObject({ ok: false, reason: "noSlab" });
  });

  it("reports a footprint that overlaps an existing structure and spawns nothing more", () => {
    const world = slabbedWorld();
    spawnAt(world, 3, 2);
    expect(spawnAt(world, 5, 4)).toMatchObject({ ok: false, reason: "occupied" });
    expect([...world.store.alive()]).toHaveLength(1);
  });

  it("reports a full entity store instead of throwing", () => {
    const world = slabbedWorld();
    for (let i = 0; i < ENTITY_CAPACITY; i++) {
      spawnEntity(world, { def: ANY_UNIT_DEF, kind: EntityKind.unit, owner: 0, x: 0, y: 0, hp: 1 });
    }
    expect(spawnAt(world, 4, 3)).toEqual({ ok: false, reason: "noRoom" });
  });
});
