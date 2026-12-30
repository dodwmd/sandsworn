import { describe, expect, it } from "vitest";
import { orderLabel } from "../../src/game/orderLabel";
import { HarvestState } from "../../src/sim/harvestState";
import { Order } from "../../src/sim/orderState";
import type { Sim } from "../../src/sim/tick";
import { buildSnapshot } from "../../src/worker/snapshotMessage";
import { order, runTicks, scene } from "./helpers/economyFixture";

const RUN_TICKS = 400;
const ELSEWHERE = { x: 2, y: 12 };

function pairsSeenWhileWorking(): Map<string, [number, number]> {
  const { sim, harvester } = scene();
  order(sim, [harvester]);
  const seen = new Map<string, [number, number]>();
  for (let tick = 0; tick < RUN_TICKS; tick++) {
    sim.step();
    const { entities } = buildSnapshot(sim, [], 0).message;
    const row = entities.id.indexOf(harvester);
    const pair: [number, number] = [entities.order[row], entities.state[row]];
    seen.set(pair.join(":"), pair);
  }
  return seen;
}

function labelOf(sim: Sim, harvester: number): string {
  const { entities } = buildSnapshot(sim, [], 0).message;
  const row = entities.id.indexOf(harvester);
  return orderLabel(entities.order[row], entities.state[row], true);
}

describe("order labels for what the sim really produces", () => {
  const seen = pairsSeenWhileWorking();
  const labels = [...seen.values()].map(([o, s]) => ({
    order: o,
    state: s,
    text: orderLabel(o, s, true),
  }));

  it("sees the harvester walk with a move order while its harvest state is not idle", () => {
    expect(seen.has(`${String(Order.Move)}:${String(HarvestState.ToGlint)}`)).toBe(true);
    expect(seen.has(`${String(Order.Move)}:${String(HarvestState.ToRefinery)}`)).toBe(true);
  });

  it("labels a working harvester by its harvest state, never as plain Moving", () => {
    const working = labels.filter((entry) => entry.state !== HarvestState.Idle);
    expect(working.length).toBeGreaterThan(0);
    expect(working.map((entry) => entry.text)).not.toContain("Moving");
    expect(new Set(working.map((entry) => entry.text))).toEqual(
      new Set(["Heading to glint", "Mining glint", "Returning to refinery", "Unloading"]),
    );
  });
});

describe("order labels for a harvester that obeys a plain order", () => {
  it("reads Idle with no order at all", () => {
    const { sim, harvester } = scene();
    sim.step();
    expect(labelOf(sim, harvester)).toBe("Idle");
  });

  it("reads Moving on the way and Idle once it has arrived", () => {
    const { sim, harvester } = scene();
    sim.submit({ type: "move", unitIds: [harvester], ...ELSEWHERE }, 0);
    sim.step();
    expect(labelOf(sim, harvester)).toBe("Moving");
    runTicks(sim, 100);
    expect(labelOf(sim, harvester)).toBe("Idle");
  });

  it("reads Holding position after a stop", () => {
    const { sim, harvester } = scene();
    sim.submit({ type: "stop", unitIds: [harvester] }, 0);
    sim.step();
    expect(labelOf(sim, harvester)).toBe("Holding position");
  });
});
