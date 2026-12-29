import { describe, expect, it } from "vitest";
import { EntityKind } from "../../src/sim/defs";
import { fromInt } from "../../src/sim/fixed";
import type { Sim } from "../../src/sim/tick";
import { MAX_SUPPLIES, spawnEntity } from "../../src/sim/world";
import {
  addSlab,
  addStructure,
  DEFS,
  entitiesOfDef,
  makeProduction,
  queueUnit,
  RULES,
  send,
  stepAll,
  supplies,
  withWorks,
} from "./support/productionFixture";

const sell = (sim: Sim, structureId: number, player = 0): string[] =>
  send(sim, { type: "sell", structureId }, player);

const plantFootprint = DEFS.structure("plant")?.def.footprint ?? { w: 0, h: 0 };
const refundFor = (structureId: string): number =>
  Math.floor(((DEFS.structure(structureId)?.def.cost ?? 0) * RULES.sellRefundPercent) / 100);

function addGrunt(sim: Sim): number {
  const entry = DEFS.unit("grunt");
  if (!entry) throw new Error("grunt");
  return spawnEntity(sim.world, {
    def: entry.index,
    kind: EntityKind.unit,
    owner: 0,
    x: fromInt(8),
    y: fromInt(8),
    hp: entry.def.hp,
  });
}

function soldEvents(sim: Sim): unknown[] {
  return sim.world.events.filter((event) => event.type === "structureSold");
}

describe("sell", () => {
  it("rounds the refund down", () => {
    const def = DEFS.structure("plant")?.def;
    if (!def) throw new Error("plant");
    const listed = def.cost;
    def.cost = 101;
    try {
      const sim = makeProduction({ ...RULES, sellRefundPercent: 50 });
      addStructure(sim, "yard", 0, [2, 2]);
      const plant = addStructure(sim, "plant", 0, [6, 2]);
      const before = supplies(sim);
      expect(sell(sim, plant)).toEqual([]);
      expect(supplies(sim)).toBe(before + 50);
    } finally {
      def.cost = listed;
    }
  });

  it("refunds nothing at zero percent but still sells", () => {
    const sim = makeProduction({ ...RULES, sellRefundPercent: 0 });
    addStructure(sim, "yard", 0, [2, 2]);
    const plant = addStructure(sim, "plant", 0, [6, 2]);
    const before = supplies(sim);
    expect(sell(sim, plant)).toEqual([]);
    expect(supplies(sim)).toBe(before);
    expect(sim.world.store.isAlive(plant)).toBe(false);
  });

  it("emits one structureSold event naming the id, footprint, site and refund", () => {
    const { sim } = withWorks();
    const [plant] = entitiesOfDef(sim, "plant");
    sim.submit({ type: "sell", structureId: plant }, 0);
    const events = sim.step();
    expect(events.filter((event) => event.type === "structureSold")).toEqual([
      {
        type: "structureSold",
        id: plant,
        owner: 0,
        x: 6,
        y: 2,
        w: plantFootprint.w,
        h: plantFootprint.h,
        refund: refundFor("plant"),
      },
    ]);
    expect(soldEvents(sim)).toEqual([]);
  });

  it("reports the credited amount when the supply ceiling clamps the refund", () => {
    const { sim } = withWorks();
    const [plant] = entitiesOfDef(sim, "plant");
    sim.world.players[0].supplies = MAX_SUPPLIES - 10;
    sim.submit({ type: "sell", structureId: plant }, 0);
    const sold = sim.step().find((event) => event.type === "structureSold");
    expect(sold).toMatchObject({ refund: 10 });
    expect(supplies(sim)).toBe(MAX_SUPPLIES);
  });

  it("emits no event for a refused sale", () => {
    const sim = makeProduction();
    const yard = addStructure(sim, "yard", 0, [2, 2]);
    sim.submit({ type: "sell", structureId: yard }, 0);
    expect(sim.step().filter((event) => event.type === "structureSold")).toEqual([]);
  });

  it("removes the structure and credits the refund share of its cost", () => {
    const { sim } = withWorks();
    const [plant] = entitiesOfDef(sim, "plant");
    const before = supplies(sim);
    expect(sell(sim, plant)).toEqual([]);
    expect(sim.world.store.isAlive(plant)).toBe(false);
    expect(supplies(sim)).toBe(before + refundFor("plant"));
    expect(refundFor("plant")).toBeGreaterThan(0);
  });

  it("leaves the slab under the structure in place", () => {
    const sim = makeProduction();
    addSlab(sim, { x: 6, y: 2, w: 2, h: 2 });
    addStructure(sim, "yard", 0, [2, 2]);
    const plant = addStructure(sim, "plant", 0, [6, 2]);
    expect(sell(sim, plant)).toEqual([]);
    expect(sim.world.grid.slab(6, 2)).toBe(true);
    expect(sim.world.grid.slab(7, 3)).toBe(true);
  });

  it("refuses a structure owned by another player and keeps it", () => {
    const sim = makeProduction();
    addStructure(sim, "yard", 0, [2, 2]);
    const theirs = addStructure(sim, "plant", 1, [10, 10]);
    const before = supplies(sim);
    expect(sell(sim, theirs)).toEqual(["wrongOwner"]);
    expect(sim.world.store.isAlive(theirs)).toBe(true);
    expect(supplies(sim)).toBe(before);
  });

  it("refuses a unit as an invalid target", () => {
    const sim = makeProduction();
    addStructure(sim, "yard", 0, [2, 2]);
    const grunt = addGrunt(sim);
    expect(sell(sim, grunt)).toEqual(["invalidTarget"]);
    expect(sim.world.store.isAlive(grunt)).toBe(true);
  });

  it("refuses to sell the last structure", () => {
    const sim = makeProduction();
    const yard = addStructure(sim, "yard", 0, [2, 2]);
    const before = supplies(sim);
    expect(sell(sim, yard)).toEqual(["lastStructure"]);
    expect(sim.world.store.isAlive(yard)).toBe(true);
    expect(supplies(sim)).toBe(before);
  });

  it("counts only the seat's own structures when guarding the last one", () => {
    const sim = makeProduction();
    const yard = addStructure(sim, "yard", 0, [2, 2]);
    addStructure(sim, "plant", 1, [10, 10]);
    addGrunt(sim);
    expect(sell(sim, yard)).toEqual(["lastStructure"]);
  });

  it("sells one of several structures even when it is the Construction Yard", () => {
    const { sim } = withWorks();
    const [yard] = entitiesOfDef(sim, "yard");
    expect(sell(sim, yard)).toEqual([]);
    expect(sim.world.store.isAlive(yard)).toBe(false);
  });

  it("drops the queue of a sold producer and refunds what it had spent", () => {
    const { sim, works } = withWorks();
    expect(queueUnit(sim, works, "hauler")).toEqual([]);
    stepAll(sim, 3);
    const { spent } = sim.world.production.items[0];
    expect(spent).toBeGreaterThan(0);
    const before = supplies(sim);
    expect(sell(sim, works)).toEqual([]);
    stepAll(sim, 1);
    expect(sim.world.production.items).toEqual([]);
    expect(supplies(sim)).toBe(before + refundFor("works") + spent);
  });
});
