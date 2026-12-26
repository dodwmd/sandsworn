import { describe, expect, it } from "vitest";
import { fromInt } from "../../src/sim/fixed";
import {
  addSlab,
  addStructure,
  entitiesOfDef,
  expectAccepted,
  makeProduction,
  queueStructure,
  queueUnit,
  send,
  stepAll,
  tileOf,
  withWorks,
  withYard,
} from "./support/productionFixture";

describe("fixed-point positions", () => {
  it("stores a spawned unit's position as 16.16 fixed point", () => {
    const { sim, works } = withWorks();
    queueUnit(sim, works, "hauler");
    stepAll(sim, 4);
    const [unitId] = entitiesOfDef(sim, "hauler");
    expect(sim.world.store.x[unitId]).toBe(fromInt(10));
    expect(sim.world.store.y[unitId]).toBe(fromInt(4));
  });

  it("stores a placed structure's position as 16.16 fixed point", () => {
    const sim = withYard();
    addSlab(sim, { x: 6, y: 6, w: 4, h: 4 });
    queueStructure(sim, "plant");
    stepAll(sim, 10);
    expectAccepted(
      send(sim, { type: "placeStructure", player: 0, structureId: "plant", x: 7, y: 8 }),
    );
    const [plant] = entitiesOfDef(sim, "plant");
    expect(sim.world.store.x[plant]).toBe(fromInt(7));
    expect(sim.world.store.y[plant]).toBe(fromInt(8));
  });

  it("reads the producer's fixed-point position to find the exit cell", () => {
    const sim = makeProduction();
    addStructure(sim, "yard", 0, [2, 2]);
    addStructure(sim, "plant", 0, [6, 2]);
    const works = addStructure(sim, "works", 0, [15, 7]);
    queueUnit(sim, works, "hauler");
    stepAll(sim, 4);
    const [unitId] = entitiesOfDef(sim, "hauler");
    expect(tileOf(sim, unitId)).toEqual([15, 9]);
  });

  it("treats tiles under a fixed-point structure as occupied when placing", () => {
    const sim = withYard();
    addSlab(sim, { x: 6, y: 6, w: 6, h: 6 });
    addStructure(sim, "yard", 0, [7, 7]);
    queueStructure(sim, "plant");
    stepAll(sim, 10);
    const place = { type: "placeStructure", player: 0, structureId: "plant", x: 6, y: 6 } as const;
    expect(send(sim, place)).toEqual(["invalidTile"]);
  });

  it("still spawns when the producer sits on the bottom edge", () => {
    const sim = makeProduction();
    addStructure(sim, "yard", 0, [2, 2]);
    addStructure(sim, "plant", 0, [6, 2]);
    const works = addStructure(sim, "works", 0, [10, 22]);
    queueUnit(sim, works, "hauler");
    stepAll(sim, 4);
    expect(entitiesOfDef(sim, "hauler")).toHaveLength(1);
  });
});
