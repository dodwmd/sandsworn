import { describe, expect, it } from "vitest";
import type { Sim } from "../../src/sim/tick";
import { despawnEntity, type SimEvent } from "../../src/sim/world";
import { HarvestState } from "../../src/sim/harvestState";
import {
  CAPACITY,
  HARVESTER_DEF,
  LIFTER_DEF,
  REFINERY_DEF,
  makeEconomySim,
  withLifter,
  order,
  runTicks,
  spawnAt,
} from "./helpers/economyFixture";

const DROP = { x: 4, y: 12 };

function stepEvents(sim: Sim, ticks: number): SimEvent[] {
  return Array.from({ length: ticks }, () => sim.step()).flat();
}

function liftedHarvester(): { sim: Sim; harvester: number; events: SimEvent[] } {
  const sim = withLifter(makeEconomySim({ harvesterSpeed: 100 }));
  sim.world.grid.setGlint(22, 12, 5000);
  sim.world.grid.setGlint(4, 4, 5000);
  const harvester = spawnAt(sim, HARVESTER_DEF, 0, [8, 12]);
  order(sim, [harvester], 22, 12);
  runTicks(sim, 2);
  const lifter = spawnAt(sim, LIFTER_DEF, 0, [8, 13]);
  sim.submit({ type: "liftPickup", lifterId: lifter, targetId: harvester }, 0);
  const events = stepEvents(sim, 20);
  sim.submit({ type: "liftDrop", lifterId: lifter, x: DROP.x, y: DROP.y }, 0);
  events.push(...stepEvents(sim, 20));
  return { sim, harvester, events };
}

describe("a harvester that a lifter carries and sets down", () => {
  it("walks on to the glint cell it was sent to and records no failure", () => {
    const { sim, harvester, events } = liftedHarvester();
    const { store } = sim.world;
    expect(events.map((event) => event.type)).toEqual(
      expect.arrayContaining(["unitLifted", "unitDropped"]),
    );
    expect(store.carriedBy[harvester]).toBe(-1);
    expect(store.retries[harvester]).toBe(0);
    expect([store.destX[harvester], store.destY[harvester]]).toEqual([22, 12]);
    expect(store.state[harvester]).toBe(HarvestState.ToGlint);
  });

  it("keeps its dock tile when it was heading home", () => {
    const sim = withLifter(makeEconomySim({ harvesterSpeed: 100 }));
    spawnAt(sim, REFINERY_DEF, 0, [18, 4]);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [8, 12]);
    sim.world.store.cargo[harvester] = CAPACITY;
    order(sim, [harvester], 22, 12);
    runTicks(sim, 2);
    const dock = [sim.world.store.destX[harvester], sim.world.store.destY[harvester]];
    const lifter = spawnAt(sim, LIFTER_DEF, 0, [8, 13]);
    sim.submit({ type: "liftPickup", lifterId: lifter, targetId: harvester }, 0);
    runTicks(sim, 20);
    sim.submit({ type: "liftDrop", lifterId: lifter, x: DROP.x, y: DROP.y }, 0);
    runTicks(sim, 20);
    const { store } = sim.world;
    expect(store.retries[harvester]).toBe(0);
    expect([store.destX[harvester], store.destY[harvester]]).toEqual(dock);
    expect(store.state[harvester]).toBe(HarvestState.ToRefinery);
  });
});

describe("a lifted harvester whose refinery is gone", () => {
  it("heads for another refinery when it is set down", () => {
    const sim = withLifter(makeEconomySim({ harvesterSpeed: 100 }));
    const first = spawnAt(sim, REFINERY_DEF, 0, [18, 4]);
    spawnAt(sim, REFINERY_DEF, 0, [18, 16]);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [8, 12]);
    sim.world.store.cargo[harvester] = CAPACITY;
    order(sim, [harvester], 22, 12);
    runTicks(sim, 2);
    const lifter = spawnAt(sim, LIFTER_DEF, 0, [8, 13]);
    sim.submit({ type: "liftPickup", lifterId: lifter, targetId: harvester }, 0);
    runTicks(sim, 20);
    despawnEntity(sim.world, first);
    sim.world.store.targetId[harvester] = first;
    sim.submit({ type: "liftDrop", lifterId: lifter, x: DROP.x, y: DROP.y }, 0);
    runTicks(sim, 30);
    expect(sim.world.store.state[harvester]).toBe(HarvestState.ToRefinery);
  });
});
