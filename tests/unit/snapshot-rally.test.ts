import { describe, expect, it } from "vitest";
import { spawnEntity } from "../../src/sim/world";
import { rallyCellAt } from "../../src/game/rally";
import { buildSnapshot } from "../../src/worker/snapshotMessage";
import { expectAccepted, send, stepAll, withWorks } from "./support/productionFixture";
import { HUT, setup } from "./support/fogFixture";

type Entities = ReturnType<typeof buildSnapshot>["message"]["entities"];

const cellOf = (entities: Entities, id: number): ReturnType<typeof rallyCellAt> =>
  rallyCellAt(entities, entities.id.indexOf(id));

describe("worker snapshot rally columns", () => {
  it("carries the rally cell of the viewer's own producer, cell zero included", () => {
    const { sim, add } = setup(16, 16);
    const near = add(0, HUT, 2, 2);
    const origin = add(0, HUT, 5, 5);
    const { store, production } = sim.world;
    production.rally.set(near, { x: 7, y: 9, gen: store.gen[near] });
    production.rally.set(origin, { x: 0, y: 0, gen: store.gen[origin] });
    const { entities } = buildSnapshot(sim, [], 0).message;
    expect(cellOf(entities, near)).toEqual({ x: 7, y: 9 });
    expect(cellOf(entities, origin)).toEqual({ x: 0, y: 0 });
  });

  it("has no rally for a structure that never set one", () => {
    const { sim, add } = setup(16, 16);
    const plain = add(0, HUT, 2, 2);
    const { entities } = buildSnapshot(sim, [], 0).message;
    expect(cellOf(entities, plain)).toBeUndefined();
  });

  it("never reveals an enemy producer's rally point", () => {
    const { sim, add } = setup(16, 16);
    const foe = add(1, HUT, 8, 8);
    const { store, production } = sim.world;
    production.rally.set(foe, { x: 3, y: 4, gen: store.gen[foe] });
    const { entities } = buildSnapshot(sim, [], 0).message;
    const row = entities.id.indexOf(foe);
    expect(cellOf(entities, foe)).toBeUndefined();
    expect([entities.rallyX[row], entities.rallyY[row]]).toEqual([0, 0]);
  });

  it("transfers the rally columns with the snapshot", () => {
    const { sim, add } = setup(16, 16);
    add(0, HUT, 2, 2);
    const { message, transfer } = buildSnapshot(sim, [], 0);
    for (const column of [message.entities.rallyX, message.entities.rallyY]) {
      expect(transfer).toContain(column.buffer);
    }
  });
});

describe("worker snapshot rally after a real setRally command", () => {
  it("shows the point the sim accepted", () => {
    const { sim, works } = withWorks();
    expectAccepted(send(sim, { type: "setRally", producerId: works, x: 20, y: 21 }));
    stepAll(sim, 1);
    const { entities } = buildSnapshot(sim, [], 0).message;
    expect(cellOf(entities, works)).toEqual({ x: 20, y: 21 });
  });

  it("never shows a point for a different entity that reused the producer's id", () => {
    const { sim, works } = withWorks();
    expectAccepted(send(sim, { type: "setRally", producerId: works, x: 20, y: 21 }));
    const { store } = sim.world;
    const { def, kind } = { def: store.def[works], kind: store.kind[works] };
    store.free(works);
    const reused = spawnEntity(sim.world, { def, kind, owner: 0, x: 0, y: 0, hp: 1 });
    expect(reused).toBe(works);
    const { entities } = buildSnapshot(sim, [], 0).message;
    expect(cellOf(entities, works)).toBeUndefined();
  });

  it("does not show a point set for another seat", () => {
    const { sim, works } = withWorks();
    expectAccepted(send(sim, { type: "setRally", producerId: works, x: 20, y: 21 }));
    const { entities } = buildSnapshot(sim, [], 1).message;
    expect(cellOf(entities, works)).toBeUndefined();
  });
});
