import { describe, expect, it } from "vitest";
import { atTicks, expectGolden } from "../golden/golden";
import { hashWorld } from "../../src/sim/hash";
import { Order } from "../../src/sim/orderState";
import { combatRig, withWeapon } from "./support/combatFixture";

describe("combat orders", () => {
  it("keeps firing at the ordered target in preference to a nearer enemy", () => {
    const rig = combatRig();
    const shooter = rig.spawn("infantry", 0, 5, 5);
    const near = rig.spawn("infantry", 1, 7, 5);
    const chosen = rig.spawn("infantry", 1, 5, 8);
    rig.sim.submit({ type: "attack", unitIds: [shooter], targetId: chosen }, 0);
    rig.run(1);
    expect([rig.hp(near), rig.hp(chosen)]).toEqual([80, 80 - 7]);
  });

  it("holds the attack order while the target is out of range", () => {
    const rig = combatRig();
    const shooter = rig.spawn("infantry", 0, 5, 5);
    const near = rig.spawn("infantry", 1, 7, 5);
    const chosen = rig.spawn("infantry", 1, 5, 20);
    rig.sim.submit({ type: "attack", unitIds: [shooter], targetId: chosen }, 0);
    rig.run(3);
    expect([rig.hp(near), rig.hp(chosen)]).toEqual([80, 80]);
    expect(rig.sim.world.store.order[shooter]).toBe(Order.Attack);
    expect(rig.sim.world.store.targetId[shooter]).toBe(chosen);
  });

  it("fires an attack order at exactly the range and not beyond", () => {
    const hitsAt = (range: number): number => {
      const rig = combatRig(withWeapon("infantry", { range }));
      const shooter = rig.spawn("infantry", 0, 7, 3);
      const target = rig.spawn("infantry", 1, 2, 3);
      rig.sim.submit({ type: "attack", unitIds: [shooter], targetId: target }, 0);
      rig.run(1);
      return rig.hp(target);
    };
    expect([hitsAt(4500), hitsAt(4499)]).toEqual([80 - 7, 80]);
  });

  it("returns to idle and acquires others when the ordered target dies", () => {
    const rig = combatRig();
    const shooter = rig.spawn("infantry", 0, 5, 5);
    const chosen = rig.spawn("infantry", 1, 5, 8);
    const other = rig.spawn("infantry", 1, 7, 5);
    rig.sim.submit({ type: "attack", unitIds: [shooter], targetId: chosen }, 0);
    rig.sim.world.store.hp[chosen] = 1;
    rig.run(1);
    expect(rig.sim.world.store.isAlive(chosen)).toBe(false);
    expect(rig.sim.world.store.order[shooter]).toBe(Order.Idle);
    expect(rig.sim.world.store.targetId[shooter]).toBe(-1);
    rig.run(12);
    expect(rig.hp(other)).toBe(80 - 7);
  });

  it("clears the ordered target of every shooter when it dies this tick", () => {
    const rig = combatRig();
    const first = rig.spawn("infantry", 0, 5, 5);
    const second = rig.spawn("infantry", 0, 5, 6);
    const chosen = rig.spawn("infantry", 1, 5, 8);
    rig.sim.submit({ type: "attack", unitIds: [first, second], targetId: chosen }, 0);
    rig.sim.world.store.hp[chosen] = 10;
    rig.run(1);
    const { order, targetId } = rig.sim.world.store;
    expect([order[first], order[second]]).toEqual([Order.Idle, Order.Idle]);
    expect([targetId[first], targetId[second]]).toEqual([-1, -1]);
  });

  it("drops an attack order aimed at a unit of its own side", () => {
    const rig = combatRig();
    const shooter = rig.spawn("infantry", 0, 5, 5);
    const friend = rig.spawn("infantry", 0, 7, 5);
    rig.sim.world.store.order[shooter] = Order.Attack;
    rig.sim.world.store.targetId[shooter] = friend;
    rig.run(2);
    expect(rig.hp(friend)).toBe(80);
    expect(rig.sim.world.store.order[shooter]).toBe(Order.Idle);
  });

  it("drops an attack order aimed at a neutral entity", () => {
    const rig = combatRig();
    const shooter = rig.spawn("infantry", 0, 5, 5);
    const neutral = rig.spawn("harvester", 1, 7, 5);
    rig.sim.world.store.owner[neutral] = -1;
    rig.sim.world.store.order[shooter] = Order.Attack;
    rig.sim.world.store.targetId[shooter] = neutral;
    rig.run(2);
    expect(rig.hp(neutral)).toBe(400);
    expect(rig.sim.world.store.order[shooter]).toBe(Order.Idle);
  });

  it("drops an attack order aimed at a sandwyrm", () => {
    const rig = combatRig();
    const shooter = rig.spawn("infantry", 0, 5, 5);
    const wyrm = rig.spawn("sandwyrm", 1, 7, 5);
    rig.sim.submit({ type: "attack", unitIds: [shooter], targetId: wyrm }, 0);
    rig.run(2);
    expect(rig.hp(wyrm)).toBe(3000);
    expect(rig.sim.world.store.order[shooter]).toBe(Order.Idle);
  });

  it.each([
    ["move", Order.Move, 80],
    ["idle", Order.Idle, 73],
    ["hold", Order.Hold, 73],
    ["attack-move", Order.AttackMove, 73],
  ])("a unit on %s order leaves the enemy at %i hit points", (_name, order, expected) => {
    const rig = combatRig();
    const shooter = rig.spawn("infantry", 0, 5, 5);
    const enemy = rig.spawn("infantry", 1, 7, 6);
    rig.sim.world.store.order[shooter] = order;
    rig.run(1);
    expect(rig.hp(enemy)).toBe(expected);
  });

  it("lets a turret structure acquire targets on its own", () => {
    const rig = combatRig();
    rig.spawn("emplacement", 0, 10, 10);
    const enemy = rig.spawn("medium-tank", 1, 14, 12);
    rig.run(1);
    expect(rig.hp(enemy)).toBe(550 - 12);
  });
});

describe("combat determinism", () => {
  function skirmishHash(): string {
    const rig = combatRig();
    for (let i = 0; i < 12; i++) {
      rig.spawn("infantry", 0, 3 + (i % 4), 4 + Math.floor(i / 4));
      rig.spawn("scout-buggy", 1, 6 + (i % 3), 4 + Math.floor(i / 3));
    }
    rig.run(60);
    return hashWorld(rig.sim.world);
  }

  it("replays to the same hash", () => {
    expect(skirmishHash()).toBe(skirmishHash());
    expectGolden("combat.skirmish", atTicks([60], [skirmishHash()]));
  });
});
