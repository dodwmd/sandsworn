import { describe, expect, it } from "vitest";
import type { SimEvent } from "../../src/sim/world";
import { ALERT_COOLDOWN_TICKS, combatRig, eventsOf } from "./support/combatFixture";

type Alert = Extract<SimEvent, { type: "assetAttacked" }>;

const alertsOf = (events: readonly SimEvent[]): Alert[] =>
  eventsOf(events, "assetAttacked") as Alert[];

describe("assetAttacked", () => {
  it("names the struck structure, its owner and its tile", () => {
    const rig = combatRig();
    const yard = rig.spawn("yard", 1, 10, 10);
    rig.spawn("infantry", 0, 6, 11);
    expect(alertsOf(rig.run(1))).toEqual([
      { type: "assetAttacked", id: yard, owner: 1, x: 10, y: 10, structure: true },
    ]);
  });

  it("marks a struck unit as not a structure", () => {
    const rig = combatRig();
    const target = rig.spawn("infantry", 1, 5, 5);
    rig.spawn("infantry", 0, 2, 3);
    expect(alertsOf(rig.run(1))).toEqual([
      expect.objectContaining({ id: target, owner: 1, structure: false }),
    ]);
  });

  it("sends at most one per asset in the cooldown and again once it has passed", () => {
    const rig = combatRig();
    rig.spawn("yard", 1, 10, 10);
    rig.spawn("infantry", 0, 6, 11);
    const ticks: number[] = [];
    for (let tick = 0; tick < ALERT_COOLDOWN_TICKS * 3; tick++) {
      if (alertsOf(rig.run(1)).length > 0) ticks.push(tick);
    }
    expect(ticks).toEqual([0, ALERT_COOLDOWN_TICKS, ALERT_COOLDOWN_TICKS * 2]);
  });

  it("throttles each asset on its own", () => {
    const rig = combatRig();
    const first = rig.spawn("infantry", 1, 5, 5);
    const second = rig.spawn("infantry", 1, 20, 20);
    rig.spawn("infantry", 0, 2, 3);
    rig.spawn("infantry", 0, 18, 20);
    const ids = alertsOf(rig.run(3)).map((alert) => alert.id);
    expect(ids.sort()).toEqual([first, second].sort());
  });

  it("is not sent for the blow that destroys the asset", () => {
    const rig = combatRig();
    const target = rig.spawn("infantry", 1, 5, 5);
    rig.sim.world.store.hp[target] = 1;
    rig.spawn("infantry", 0, 2, 3);
    const events = rig.run(1);
    expect(alertsOf(events)).toEqual([]);
    expect(eventsOf(events, "unitDied")).toHaveLength(1);
  });

  it("is not sent for a neutral asset", () => {
    const rig = combatRig();
    rig.spawn("sandwyrm", -1, 5, 5);
    rig.spawn("infantry", 0, 2, 3);
    expect(alertsOf(rig.run(3))).toEqual([]);
  });

  it("is not sent when nothing is hit", () => {
    const rig = combatRig();
    rig.spawn("infantry", 1, 5, 5);
    expect(alertsOf(rig.run(5))).toEqual([]);
  });
});
