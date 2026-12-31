import { describe, expect, it } from "vitest";
import { EntityKind, type DefLookup } from "../../src/sim/defs";
import { fromInt } from "../../src/sim/fixed";
import type { Sim } from "../../src/sim/tick";
import { spawnEntity } from "../../src/sim/world";
import {
  addStructure,
  DEFS,
  GRUNT,
  entitiesOfDef,
  expectAccepted,
  itemsOf,
  makeProduction,
  queueStructure,
  queueUnit,
  RULES,
  send,
  stepAll,
  supplies,
  tileOf,
  withWorks,
  withYard,
} from "./support/productionFixture";

function fillFreeCells(sim: Sim): number[] {
  const { grid } = sim.world;
  const blockers: number[] = [];
  for (let y = 0; y < grid.height; y++) {
    for (let x = 0; x < grid.width; x++) {
      const unit = {
        def: GRUNT,
        kind: EntityKind.unit,
        owner: 1,
        x: fromInt(x),
        y: fromInt(y),
        hp: 1,
      };
      blockers.push(spawnEntity(sim.world, unit));
    }
  }
  return blockers;
}

describe("queueUnit", () => {
  it("enqueues on a producer that lists the unit", () => {
    const { sim, works } = withWorks();
    expectAccepted(queueUnit(sim, works, "grunt"));
    expect(itemsOf(sim)).toHaveLength(1);
  });

  it.each([
    ["an unknown unit", "nothing-here", "unknownDefinition"],
    ["a structure id", "plant", "unknownDefinition"],
    ["a unit the producer does not list", "orphan", "notProducer"],
  ])("rejects %s", (_name, id, reason) => {
    const { sim, works } = withWorks();
    expect(queueUnit(sim, works, id)).toEqual([reason]);
  });

  it("rejects a producer that is not a structure or lists no units", () => {
    const { sim } = withWorks();
    const plant = entitiesOfDef(sim, "plant")[0];
    expect(queueUnit(sim, plant, "grunt")).toEqual(["notProducer"]);
  });

  it("rejects a unit entity whose def index happens to name a producer", () => {
    const { sim } = withWorks();
    const works = DEFS.structure("works");
    const impostor = spawnEntity(sim.world, {
      def: works?.index ?? -1,
      kind: EntityKind.unit,
      owner: 0,
      x: 0,
      y: 0,
      hp: 1,
    });
    expect(queueUnit(sim, impostor, "grunt")).toEqual(["notProducer"]);
  });

  it("skips items of a player the world does not know without throwing", () => {
    const { sim, works } = withWorks();
    queueUnit(sim, works, "grunt");
    const [known] = sim.world.production.items;
    const before = known.progress;
    sim.world.production.items.push({
      ...known,
      id: 99,
      player: 9,
      producerId: -1,
      producerGen: 0,
    });
    expect(() => stepAll(sim, 2)).not.toThrow();
    expect(sim.world.production.items.find((item) => item.id === 99)?.progress).toBe(before);
  });

  it("rejects a unit whose producedBy does not name the producer", () => {
    const { sim, works } = withWorks();
    expect(queueUnit(sim, works, "stray")).toEqual(["notProducer"]);
  });

  it("rejects a unit outside the faction roster", () => {
    const red = DEFS.faction("red");
    if (!red) throw new Error("red");
    const roster = red.units.filter((id) => id !== "hauler");
    const restricted: DefLookup = {
      ...DEFS,
      faction: (id) => (id === "red" ? { ...red, units: roster } : DEFS.faction(id)),
    };
    const sim = makeProduction(RULES, restricted);
    addStructure(sim, "yard", 0, [2, 2]);
    addStructure(sim, "plant", 0, [6, 2]);
    const works = addStructure(sim, "works", 0, [10, 2]);
    expect(queueUnit(sim, works, "hauler")).toEqual(["notAllowed"]);
    expectAccepted(queueUnit(sim, works, "grunt"));
  });

  it("never spawns a unit with zero hit points", () => {
    const red = DEFS.faction("red");
    if (!red) throw new Error("red");
    const frail: DefLookup = {
      ...DEFS,
      faction: (id) =>
        id === "red"
          ? { ...red, modifiers: { ...red.modifiers, unitHealth: 1 } }
          : DEFS.faction(id),
    };
    const sim = makeProduction(RULES, frail);
    addStructure(sim, "yard", 0, [2, 2]);
    addStructure(sim, "plant", 0, [6, 2]);
    const works = addStructure(sim, "works", 0, [10, 2]);
    queueUnit(sim, works, "hauler");
    stepAll(sim, 5);
    expect(sim.world.store.hp[entitiesOfDef(sim, "hauler")[0]]).toBe(1);
  });

  it("rejects when supplies are below the unit cost modifier, accepts at it", () => {
    const sim = makeProduction();
    const works = addStructure(sim, "works", 1, [10, 2]);
    sim.world.players[1].supplies = 49;
    expect(queueUnit(sim, works, "grunt", 1)).toEqual(["notEnoughSupplies"]);
    sim.world.players[1].supplies = 50;
    expectAccepted(queueUnit(sim, works, "grunt", 1));
  });

  it("limits each producer's queue separately", () => {
    const { sim, works } = withWorks();
    const second = addStructure(sim, "works", 0, [14, 2]);
    for (let i = 0; i < RULES.queueLimit; i++) expectAccepted(queueUnit(sim, works, "grunt"));
    expect(queueUnit(sim, works, "grunt")).toEqual(["queueFull"]);
    expectAccepted(queueUnit(sim, second, "grunt"));
  });

  it("builds each producer's queue in parallel", () => {
    const { sim, works } = withWorks();
    const second = addStructure(sim, "works", 0, [14, 2]);
    addStructure(sim, "plant", 0, [18, 2]);
    queueUnit(sim, works, "grunt");
    queueUnit(sim, second, "grunt");
    expect(itemsOf(sim).map((item) => item.progress)).toEqual([2000, 1000]);
  });
});

describe("unit completion", () => {
  it("spawns the unit for the right owner below the producer after buildTime", () => {
    const { sim, works } = withWorks();
    queueUnit(sim, works, "hauler");
    const events = stepAll(sim, 4);
    expect(entitiesOfDef(sim, "hauler")).toHaveLength(1);
    expect(events.filter((e) => e.type === "buildComplete")).toHaveLength(1);
    const unitId = entitiesOfDef(sim, "hauler")[0];
    const { store } = sim.world;
    expect([store.owner[unitId], store.x[unitId], store.y[unitId]]).toEqual([
      0,
      fromInt(10),
      fromInt(4),
    ]);
    expect(store.hp[unitId]).toBe(200);
    expect(itemsOf(sim)).toHaveLength(0);
    expect(supplies(sim)).toBe(950);
  });

  it("spawns at the exit and heads for the rally point when one is set", () => {
    const { sim, works } = withWorks();
    expectAccepted(send(sim, { type: "setRally", producerId: works, x: 20, y: 20 }));
    queueUnit(sim, works, "hauler");
    stepAll(sim, 4);
    const unitId = entitiesOfDef(sim, "hauler")[0];
    expect(tileOf(sim, unitId)).toEqual([10, 4]);
    expect([sim.world.store.destX[unitId], sim.world.store.destY[unitId]]).toEqual([20, 20]);
  });

  it("finds the nearest free cell when the exit is occupied", () => {
    const { sim, works } = withWorks();
    queueUnit(sim, works, "hauler");
    queueUnit(sim, works, "hauler");
    stepAll(sim, 9);
    const cells = entitiesOfDef(sim, "hauler").map((id) => tileOf(sim, id).join(","));
    expect(new Set(cells).size).toBe(2);
    expect(cells).toContain("10,4");
  });

  it("applies unit cost and health modifiers of the faction", () => {
    const sim = makeProduction();
    const works = addStructure(sim, "works", 1, [10, 2]);
    addStructure(sim, "plant", 1, [6, 2]);
    queueUnit(sim, works, "grunt", 1);
    stepAll(sim, 19);
    const unitId = entitiesOfDef(sim, "grunt")[0];
    expect(sim.world.store.owner[unitId]).toBe(1);
    expect(sim.world.store.hp[unitId]).toBe(50);
    expect(supplies(sim, 1)).toBe(950);
  });

  it("drops a producer's queue and refunds when the producer is gone", () => {
    const { sim, works } = withWorks();
    queueUnit(sim, works, "grunt");
    stepAll(sim, 3);
    sim.world.store.free(works);
    stepAll(sim, 1);
    expect(itemsOf(sim)).toHaveLength(0);
    expect(supplies(sim)).toBe(1000);
  });

  it("never puts two units finished in the same tick on one cell", () => {
    const { sim, works } = withWorks();
    const second = addStructure(sim, "works", 0, [14, 2]);
    send(sim, { type: "setRally", producerId: works, x: 20, y: 20 });
    send(sim, { type: "setRally", producerId: second, x: 20, y: 20 });
    sim.submit({ type: "queueUnit", player: 0, producerId: works, unitId: "hauler" }, 0);
    sim.submit({ type: "queueUnit", player: 0, producerId: second, unitId: "hauler" }, 0);
    stepAll(sim, 10);
    const cells = entitiesOfDef(sim, "hauler").map((id) => tileOf(sim, id).join(","));
    expect(new Set(cells).size).toBe(2);
  });

  it("waits while no free cell exists and spawns once one opens", () => {
    const { sim, works } = withWorks();
    const blockers = fillFreeCells(sim);
    queueUnit(sim, works, "hauler");
    stepAll(sim, 8);
    expect(entitiesOfDef(sim, "hauler")).toHaveLength(0);
    expect(itemsOf(sim)[0].ready).toBe(true);
    sim.world.store.free(blockers[0]);
    stepAll(sim, 1);
    expect(entitiesOfDef(sim, "hauler")).toHaveLength(1);
    expect(itemsOf(sim)).toHaveLength(0);
  });
});

describe("setRally", () => {
  it("rejects a producer that builds no units", () => {
    const { sim } = withWorks();
    const plant = entitiesOfDef(sim, "plant")[0];
    expect(send(sim, { type: "setRally", producerId: plant, x: 3, y: 3 })).toEqual(["notProducer"]);
  });

  it("rejects an entity that is not a structure", () => {
    const { sim, works } = withWorks();
    queueUnit(sim, works, "hauler");
    stepAll(sim, 4);
    const unitId = entitiesOfDef(sim, "hauler")[0];
    expect(send(sim, { type: "setRally", producerId: unitId, x: 3, y: 3 })).toEqual([
      "notProducer",
    ]);
  });
});

describe("cancelQueue", () => {
  it("refunds exactly the amount spent and removes the item", () => {
    const sim = withYard();
    queueStructure(sim, "plant");
    stepAll(sim, 3);
    const { id } = itemsOf(sim)[0];
    expectAccepted(send(sim, { type: "cancelQueue", player: 0, itemId: id }));
    expect(supplies(sim)).toBe(1000);
    expect(itemsOf(sim)).toHaveLength(0);
  });

  it("refunds a ready structure in full", () => {
    const sim = withYard();
    queueStructure(sim, "plant");
    stepAll(sim, 10);
    const { id } = itemsOf(sim)[0];
    send(sim, { type: "cancelQueue", player: 0, itemId: id });
    expect(supplies(sim)).toBe(1000);
  });

  it("refunds a unit item", () => {
    const { sim, works } = withWorks();
    queueUnit(sim, works, "grunt");
    const { id } = itemsOf(sim)[0];
    send(sim, { type: "cancelQueue", player: 0, itemId: id });
    expect(supplies(sim)).toBe(1000);
  });

  it("rejects unknown items and other players' items", () => {
    const sim = withYard();
    queueStructure(sim, "plant");
    const { id } = itemsOf(sim)[0];
    expect(send(sim, { type: "cancelQueue", player: 1, itemId: id }, 1)).toEqual(["unknownItem"]);
    expect(send(sim, { type: "cancelQueue", player: 0, itemId: id + 50 })).toEqual(["unknownItem"]);
    expect(itemsOf(sim)).toHaveLength(1);
  });

  it("lets the next item start once the first is cancelled", () => {
    const sim = withYard();
    queueStructure(sim, "plant");
    queueStructure(sim, "plant");
    send(sim, { type: "cancelQueue", player: 0, itemId: itemsOf(sim)[0].id });
    expect(itemsOf(sim)).toHaveLength(1);
    expect(itemsOf(sim)[0].progress).toBeGreaterThan(0);
  });

  it("rejects absurd ids quickly without scanning anything", () => {
    const sim = withYard();
    const reasons = send(sim, { type: "cancelQueue", player: 0, itemId: 2 ** 53 - 1 });
    expect(reasons).toEqual(["unknownItem"]);
    expect(send(sim, { type: "cancelQueue", player: 0, itemId: 2 ** 53 })).toEqual([
      "malformedCommand",
    ]);
  });
});
