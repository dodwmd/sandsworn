import { describe, expect, it } from "vitest";
import type { Command } from "../../src/sim/commands";
import { Order } from "../../src/sim/orderState";
import { buildHud } from "../../src/worker/hudRecord";
import { queueRig } from "./support/queueRig";

type Rig = ReturnType<typeof queueRig>;

function sendAs(rig: Rig, owner: number, command: Command): void {
  rig.sim.submit(command, owner);
  rig.run(1);
}

function busyUnit(rig: Rig, owner: number, x: number): number {
  const id = rig.spawn("infantry", owner, x, 3);
  sendAs(rig, owner, { type: "move", unitIds: [id], x: 30, y: 30 });
  return id;
}

describe("hud queued legs", () => {
  it("lists the own legs in unit then leg order, ground legs with a cell and no target", () => {
    const rig = queueRig();
    const a = busyUnit(rig, 0, 3);
    rig.submit({ type: "move", unitIds: [a], x: 10, y: 11, queued: true });
    rig.submit({ type: "attackMove", unitIds: [a], x: 12, y: 13, queued: true });
    expect(buildHud(rig.sim.world, 0).queuedLegs).toEqual([
      { unit: a, order: Order.Move, x: 10, y: 11, target: -1 },
      { unit: a, order: Order.AttackMove, x: 12, y: 13, target: -1 },
    ]);
  });

  it("names the target of a live attack leg and drops one whose target is gone", () => {
    const rig = queueRig();
    const a = busyUnit(rig, 0, 3);
    const foe = rig.spawn("infantry", 1, 20, 20);
    rig.submit({ type: "attack", unitIds: [a], targetId: foe, queued: true });
    expect(buildHud(rig.sim.world, 0).queuedLegs).toEqual([
      { unit: a, order: Order.Attack, x: 0, y: 0, target: foe },
    ]);
    rig.sim.world.store.free(foe);
    expect(buildHud(rig.sim.world, 0).queuedLegs).toEqual([]);
  });

  it("never sends the opponent's legs, and a plain order empties the list", () => {
    const rig = queueRig();
    const mine = busyUnit(rig, 0, 3);
    const theirs = busyUnit(rig, 1, 5);
    rig.submit({ type: "move", unitIds: [mine], x: 9, y: 9, queued: true });
    sendAs(rig, 1, { type: "move", unitIds: [theirs], x: 9, y: 9, queued: true });
    expect(buildHud(rig.sim.world, 0).queuedLegs.map((leg) => leg.unit)).toEqual([mine]);
    expect(buildHud(rig.sim.world, 1).queuedLegs.map((leg) => leg.unit)).toEqual([theirs]);
    rig.submit({ type: "move", unitIds: [mine], x: 2, y: 2 });
    expect(buildHud(rig.sim.world, 0).queuedLegs).toEqual([]);
  });
});
