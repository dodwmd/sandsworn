import { describe, expect, it } from "vitest";
import { EntityKind } from "../../src/sim/defs";
import type { Sim } from "../../src/sim/tick";
import { spawnEntity } from "../../src/sim/world";
import {
  addSlab,
  entitiesOfDef,
  GRUNT,
  itemsOf,
  queueStructure,
  queueUnit,
  send,
  stepAll,
  withWorks,
  withYard,
} from "./support/productionFixture";

describe("a full entity store", () => {
  function fillStore(sim: Sim): void {
    const { store } = sim.world;
    while (store.hasRoom()) {
      spawnEntity(sim.world, { def: GRUNT, kind: EntityKind.unit, owner: 1, x: 0, y: 0, hp: 1 });
    }
  }

  it("keeps a finished unit waiting instead of throwing, then spawns when room opens", () => {
    const { sim, works } = withWorks();
    queueUnit(sim, works, "hauler");
    fillStore(sim);
    expect(() => stepAll(sim, 8)).not.toThrow();
    expect(itemsOf(sim)[0].ready).toBe(true);
    sim.world.store.free(sim.world.store.highWater - 1);
    stepAll(sim, 1);
    expect(entitiesOfDef(sim, "hauler")).toHaveLength(1);
    expect(itemsOf(sim)).toHaveLength(0);
  });

  it("rejects placing a structure without consuming the ready item", () => {
    const sim = withYard();
    addSlab(sim, { x: 6, y: 6, w: 4, h: 4 });
    queueStructure(sim, "plant");
    stepAll(sim, 10);
    fillStore(sim);
    const place = { type: "placeStructure", player: 0, structureId: "plant", x: 6, y: 6 } as const;
    expect(send(sim, place)).toEqual(["invalidTile"]);
    expect(itemsOf(sim)[0].ready).toBe(true);
  });
});
