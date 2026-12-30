import { describe, expect, it } from "vitest";
import { orderLabel } from "../../src/game/orderLabel";
import { HarvestState } from "../../src/sim/harvestState";
import { Order } from "../../src/sim/orderState";
import type { Sim } from "../../src/sim/tick";
import { buildSnapshot } from "../../src/worker/snapshotMessage";
import { order, runTicks, scene, spawnAt, TANK_DEF } from "./helpers/economyFixture";

const WORK_TICKS = 40;

function labelOf(sim: Sim, id: number, harvests: boolean): string {
  const { entities } = buildSnapshot(sim, [], 0).message;
  const row = entities.id.indexOf(id);
  return orderLabel(entities.order[row], entities.state[row], harvests);
}

describe("the Holding label for what the sim really holds", () => {
  it("labels a stopped harvester as holding, not idle", () => {
    const { sim, harvester } = scene();
    order(sim, [harvester]);
    runTicks(sim, WORK_TICKS);
    sim.submit({ type: "stop", unitIds: [harvester] }, 0);
    runTicks(sim, 2);
    expect(sim.world.store.order[harvester]).toBe(Order.Hold);
    expect(sim.world.store.state[harvester]).toBe(HarvestState.Idle);
    expect(labelOf(sim, harvester, true)).toBe("Holding position");
  });

  it("labels a harvester told to hold the same way", () => {
    const { sim, harvester } = scene();
    sim.submit({ type: "holdPosition", unitIds: [harvester] }, 0);
    runTicks(sim, 2);
    expect(labelOf(sim, harvester, true)).toBe("Holding position");
  });

  it("labels a held fighting unit as holding and a plain unit as idle", () => {
    const { sim } = scene();
    const tank = spawnAt(sim, TANK_DEF, 0, [4, 4]);
    expect(labelOf(sim, tank, false)).toBe("Idle");
    sim.submit({ type: "holdPosition", unitIds: [tank] }, 0);
    runTicks(sim, 2);
    expect(labelOf(sim, tank, false)).toBe("Holding position");
  });
});
