import { describe, expect, it } from "vitest";
import { HarvestState } from "../../src/sim/harvestState";
import {
  CAPACITY,
  HARVESTER_DEF,
  LIFTER_DEF,
  REFINERY_DEF,
  makeEconomySim,
  order,
  runTicks,
  spawnAt,
} from "./helpers/economyFixture";

const DROP = { x: 4, y: 12 };

function liftedHarvester(): { sim: ReturnType<typeof makeEconomySim>; harvester: number } {
  const sim = makeEconomySim({ lifter: true, harvesterSpeed: 50 });
  sim.world.grid.setGlint(20, 12, 5000);
  sim.world.grid.setGlint(4, 4, 5000);
  const harvester = spawnAt(sim, HARVESTER_DEF, 0, [8, 12]);
  order(sim, [harvester], 20, 12);
  runTicks(sim, 2);
  const lifter = spawnAt(sim, LIFTER_DEF, 0, [8, 14]);
  sim.submit({ type: "liftPickup", lifterId: lifter, targetId: harvester }, 0);
  runTicks(sim, 40);
  sim.submit({ type: "liftDrop", lifterId: lifter, x: DROP.x, y: DROP.y }, 0);
  runTicks(sim, 40);
  return { sim, harvester };
}

describe("a harvester that a lifter carries and sets down", () => {
  it("walks on to the glint cell it was sent to and records no failure", () => {
    const { sim, harvester } = liftedHarvester();
    const { store } = sim.world;
    expect(store.carriedBy[harvester]).toBe(-1);
    expect(store.retries[harvester]).toBe(0);
    expect([store.destX[harvester], store.destY[harvester]]).toEqual([20, 12]);
    expect(store.state[harvester]).toBe(HarvestState.ToGlint);
  });

  it("keeps its dock tile when it was heading home", () => {
    const sim = makeEconomySim({ lifter: true, harvesterSpeed: 50 });
    spawnAt(sim, REFINERY_DEF, 0, [18, 4]);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [8, 12]);
    sim.world.store.cargo[harvester] = CAPACITY;
    order(sim, [harvester], 20, 12);
    runTicks(sim, 2);
    const dock = [sim.world.store.destX[harvester], sim.world.store.destY[harvester]];
    const lifter = spawnAt(sim, LIFTER_DEF, 0, [8, 14]);
    sim.submit({ type: "liftPickup", lifterId: lifter, targetId: harvester }, 0);
    runTicks(sim, 40);
    sim.submit({ type: "liftDrop", lifterId: lifter, x: DROP.x, y: DROP.y }, 0);
    runTicks(sim, 40);
    const { store } = sim.world;
    expect(store.retries[harvester]).toBe(0);
    expect([store.destX[harvester], store.destY[harvester]]).toEqual(dock);
    expect(store.state[harvester]).toBe(HarvestState.ToRefinery);
  });
});
