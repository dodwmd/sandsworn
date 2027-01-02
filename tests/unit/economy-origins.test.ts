import { describe, expect, it } from "vitest";
import { createDefLookup, EntityKind } from "../../src/sim/defs";
import { harvesterSpecAt, refinerySpecAt, economyTables } from "../../src/sim/economyTables";
import { fromInt } from "../../src/sim/fixed";
import { HarvestState } from "../../src/sim/harvestState";
import type { Sim } from "../../src/sim/tick";
import { despawnEntity, spawnEntity } from "../../src/sim/world";
import {
  CAPACITY,
  DEF_COUNT,
  HARVESTER_DEF,
  SPEEDS,
  REFINERY_DEF,
  TABLES,
  makeEconomySim,
  order,
  runTicks,
  spawnAt,
  stateOf,
} from "./helpers/economyFixture";

function destinationOf(sim: Sim, id: number): number[] {
  return [sim.world.store.destX[id], sim.world.store.destY[id]];
}

describe("where the next glint search starts", () => {
  it("starts at the harvester when the target cell is emptied before arrival", () => {
    const sim = makeEconomySim({ movement: false });
    for (const [x, y] of [
      [6, 2],
      [2, 6],
      [8, 3],
    ])
      sim.world.grid.setGlint(x, y, 50);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    order(sim, [harvester]);
    sim.step();
    sim.world.grid.setGlint(6, 2, 0);
    sim.step();
    expect(destinationOf(sim, harvester)).toEqual([2, 6]);
    expect(stateOf(sim, harvester)).toBe(HarvestState.ToGlint);
  });

  it("starts at the cell when the cell is emptied while mining", () => {
    const sim = makeEconomySim({ movement: false });
    for (const [x, y] of [
      [2, 2],
      [8, 5],
    ])
      sim.world.grid.setGlint(x, y, 50);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [5, 2]);
    sim.world.grid.setGlint(6, 2, 1);
    order(sim, [harvester]);
    runTicks(sim, 3);
    expect(destinationOf(sim, harvester)).toEqual([8, 5]);
  });

  it("starts at the harvester after unloading, not at the refinery", () => {
    const sim = makeEconomySim({ movement: false });
    spawnAt(sim, REFINERY_DEF, 0, [10, 2]);
    for (const [x, y] of [
      [13, 8],
      [5, 2],
    ])
      sim.world.grid.setGlint(x, y, 50);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    sim.world.store.cargo[harvester] = CAPACITY;
    order(sim, [harvester], 5, 2);
    sim.step();
    sim.world.store.x[harvester] = fromInt(13);
    runTicks(sim, 10);
    expect(destinationOf(sim, harvester)).toEqual([13, 8]);
  });
});

describe("trusting refinery links", () => {
  it("does not accept a freed slot even if its generation counter wrapped", () => {
    const sim = makeEconomySim({ movement: false });
    const refinery = spawnAt(sim, REFINERY_DEF, 0, [10, 2]);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    sim.world.store.cargo[harvester] = CAPACITY;
    order(sim, [harvester]);
    sim.step();
    despawnEntity(sim.world, refinery);
    sim.world.store.gen[refinery] = sim.world.store.refineryGen[harvester];
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.Idle);
  });
});

describe("defs outside the tables", () => {
  it.each([DEF_COUNT, DEF_COUNT + 5])("rejects a harvest for def %i", (def) => {
    const sim = makeEconomySim({ movement: false });
    const stranger = spawnAt(sim, def, 0, [3, 3]);
    order(sim, [stranger]);
    const reasons = sim
      .step()
      .map((event) => (event.type === "commandRejected" ? event.reason : ""));
    expect(reasons).toEqual(["unknownUnit"]);
  });

  it.each([-1, 0x7fffffff, DEF_COUNT, DEF_COUNT + 5])("has no spec for def %i", (def) => {
    const tables = economyTables(TABLES, createDefLookup(TABLES), SPEEDS);
    expect(harvesterSpecAt(tables, def)).toBeNull();
    expect(refinerySpecAt(tables, def)).toBeNull();
  });

  it("rejects a harvest for a unit whose def index is negative", () => {
    const sim = makeEconomySim({ movement: false });
    const stranger = spawnEntity(sim.world, {
      def: -1,
      kind: EntityKind.unit,
      owner: 0,
      x: fromInt(3),
      y: fromInt(3),
      hp: 100,
    });
    order(sim, [stranger]);
    const events = sim.step();
    expect(events.map((event) => (event.type === "commandRejected" ? event.reason : ""))).toEqual([
      "unknownUnit",
    ]);
  });

  it("leaves a stranger that carries a harvest state alone", () => {
    const sim = makeEconomySim({ movement: false });
    const stranger = spawnAt(sim, DEF_COUNT, 0, [3, 3]);
    sim.world.store.state[stranger] = HarvestState.Mining;
    runTicks(sim, 3);
    expect(stateOf(sim, stranger)).toBe(HarvestState.Mining);
  });
});
