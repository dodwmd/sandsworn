import { describe, expect, it } from "vitest";
import { orderLabel } from "../../src/game/orderLabel";
import { HarvestState } from "../../src/sim/harvestState";
import { Order } from "../../src/sim/orderState";
import { buildSnapshot } from "../../src/worker/snapshotMessage";
import { order, scene } from "./helpers/economyFixture";

const RUN_TICKS = 400;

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
