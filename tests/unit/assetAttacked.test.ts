import { describe, expect, it } from "vitest";
import { despawnEntity, type SimEvent } from "../../src/sim/world";
import { ALERT_COOLDOWN_TICKS, combatRig, data, eventsOf } from "./support/combatFixture";

type Alert = Extract<SimEvent, { type: "assetAttacked" }>;

const SEAT_UNDER_FIRE = 1;
const WEAPON_COOLDOWN = data.units.get("infantry")?.weapon?.cooldown ?? 1;
const FIRST_DUE_TICK = Math.ceil(ALERT_COOLDOWN_TICKS / WEAPON_COOLDOWN) * WEAPON_COOLDOWN;

const alertsOf = (events: readonly SimEvent[]): Alert[] =>
  (eventsOf(events, "assetAttacked") as Alert[]).filter((alert) => alert.owner === SEAT_UNDER_FIRE);

const alertsOn = (events: readonly SimEvent[], id: number): Alert[] =>
  (eventsOf(events, "assetAttacked") as Alert[]).filter((alert) => alert.id === id);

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
    for (let tick = 0; tick <= FIRST_DUE_TICK * 2; tick++) {
      if (alertsOf(rig.run(1)).length > 0) ticks.push(tick);
    }
    expect(ticks).toEqual([0, FIRST_DUE_TICK, FIRST_DUE_TICK * 2]);
  });

  it("throttles each asset on its own", () => {
    const rig = combatRig();
    const first = rig.spawn("infantry", 1, 5, 5);
    const second = rig.spawn("infantry", 1, 20, 20);
    rig.spawn("infantry", 0, 2, 3);
    rig.spawn("infantry", 0, 18, 20);
    const ids = alertsOf(rig.run(3)).map((alert) => alert.id);
    expect(ids).toHaveLength(2);
    expect(new Set(ids)).toEqual(new Set([first, second]));
  });

  it("is not sent for the blow that destroys the asset", () => {
    const rig = combatRig();
    const target = rig.spawn("infantry", 1, 5, 5);
    rig.sim.world.store.hp[target] = 1;
    rig.spawn("infantry", 0, 2, 3);
    const events = rig.run(1);
    expect(eventsOf(events, "unitDied")).toEqual([expect.objectContaining({ id: target })]);
    expect(alertsOn(events, target)).toEqual([]);
  });

  it("is not sent for a neutral asset that is hit", () => {
    const rig = combatRig();
    const wyrm = rig.spawn("sandwyrm", -1, 5, 5);
    rig.spawn("infantry", 0, 2, 3);
    const fullHp = rig.hp(wyrm);
    const events = rig.run(3);
    expect(rig.hp(wyrm)).toBeLessThan(fullHp);
    expect(alertsOn(events, wyrm)).toEqual([]);
  });

  it("alerts a new asset in a freed slot without waiting out the old one's cooldown", () => {
    const rig = combatRig();
    const first = rig.spawn("infantry", 1, 5, 5);
    rig.spawn("infantry", 0, 2, 3);
    rig.run(1);
    despawnEntity(rig.sim.world, first);
    const newcomer = rig.spawn("infantry", 1, 5, 5);
    const events = rig.run(WEAPON_COOLDOWN);
    expect(newcomer).toBe(first);
    expect(alertsOn(events, newcomer)).toHaveLength(1);
  });

  it("is not sent when nothing is hit", () => {
    const rig = combatRig();
    rig.spawn("infantry", 1, 5, 5);
    expect(alertsOf(rig.run(5))).toEqual([]);
  });
});
