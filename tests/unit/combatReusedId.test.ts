import { describe, expect, it } from "vitest";
import { Order } from "../../src/sim/orderState";
import { despawnEntity } from "../../src/sim/world";
import { combatRig } from "./support/combatFixture";

const NO_TARGET = -1;

function attackThenReuseId(): {
  rig: ReturnType<typeof combatRig>;
  shooter: number;
  newcomer: number;
  newcomerHp: number;
} {
  const rig = combatRig();
  const shooter = rig.spawn("infantry", 0, 4, 4);
  const victim = rig.spawn("infantry", 1, 6, 4);
  rig.sim.submit({ type: "attack", unitIds: [shooter], targetId: victim }, 0);
  rig.run(1);
  despawnEntity(rig.sim.world, victim);
  const newcomer = rig.spawn("power", 1, 6, 4);
  return { rig, shooter, newcomer, newcomerHp: rig.hp(newcomer) };
}

describe("an attack order whose target id is reused by another entity", () => {
  it("reuses the freed id", () => {
    const { newcomer, rig, shooter } = attackThenReuseId();
    expect(newcomer).toBe(rig.sim.world.store.targetId[shooter]);
  });

  it("returns the shooter to idle and leaves the newcomer unhurt", () => {
    const { rig, shooter, newcomer, newcomerHp } = attackThenReuseId();
    rig.run(1);
    const { store } = rig.sim.world;
    expect([store.order[shooter], store.targetId[shooter], rig.hp(newcomer)]).toEqual([
      Order.Idle,
      NO_TARGET,
      newcomerHp,
    ]);
  });
});

describe("an attack order on a target that is still the same entity", () => {
  it("keeps the order and keeps firing", () => {
    const rig = combatRig();
    const shooter = rig.spawn("infantry", 0, 4, 4);
    const victim = rig.spawn("infantry", 1, 6, 4);
    rig.sim.submit({ type: "attack", unitIds: [shooter], targetId: victim }, 0);
    rig.run(1);
    const { store } = rig.sim.world;
    expect([store.order[shooter], store.targetId[shooter], rig.hp(victim) < 80]).toEqual([
      Order.Attack,
      victim,
      true,
    ]);
  });
});

describe("a shooter whose attack target id was reused by an out-of-range entity", () => {
  it("drops the stale order and fires at a hostile in range in the same tick", () => {
    const rig = combatRig();
    const shooter = rig.spawn("infantry", 0, 4, 4);
    const pad = rig.spawn("harvester", 0, 30, 30);
    despawnEntity(rig.sim.world, pad);
    const victim = rig.spawn("infantry", 1, 20, 20);
    expect(rig.sim.world.store.gen[victim]).toBeGreaterThan(0);
    rig.sim.submit({ type: "attack", unitIds: [shooter], targetId: victim }, 0);
    rig.run(1);
    despawnEntity(rig.sim.world, victim);
    const newcomer = rig.spawn("infantry", 1, 25, 25);
    const bystander = rig.spawn("infantry", 1, 6, 4);
    rig.run(1);
    expect([newcomer, rig.hp(bystander) < 80, rig.sim.world.store.order[shooter]]).toEqual([
      victim,
      true,
      Order.Idle,
    ]);
  });
});

describe("an attack order on a target whose slot was recycled before it spawned", () => {
  it("keeps the order, because the stored generation is the target's own", () => {
    const rig = combatRig();
    const shooter = rig.spawn("infantry", 0, 4, 4);
    const pad = rig.spawn("harvester", 0, 30, 30);
    despawnEntity(rig.sim.world, pad);
    const victim = rig.spawn("infantry", 1, 6, 4);
    rig.sim.submit({ type: "attack", unitIds: [shooter], targetId: victim }, 0);
    rig.run(1);
    const { store } = rig.sim.world;
    expect([store.gen[victim] > 0, store.order[shooter], store.targetId[shooter]]).toEqual([
      true,
      Order.Attack,
      victim,
    ]);
  });
});
