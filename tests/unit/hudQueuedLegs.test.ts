import { describe, expect, it } from "vitest";
import type { Command } from "../../src/sim/commands";
import { buildHud } from "../../src/worker/hudRecord";
import { groundLeg, legRows, type LegRow } from "./support/legRows";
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

const legsOf = (rig: Rig, player: number, visible?: ReadonlySet<number>): LegRow[] =>
  legRows(buildHud(rig.sim.world, player, visible).queuedLegs);

describe("hud queued legs", () => {
  it("lists the own legs in leg order, ground legs with a cell and no target", () => {
    const rig = queueRig();
    const a = busyUnit(rig, 0, 3);
    rig.submit({ type: "move", unitIds: [a], x: 10, y: 11, queued: true });
    rig.submit({ type: "attackMove", unitIds: [a], x: 12, y: 13, queued: true });
    expect(legsOf(rig, 0)).toEqual([groundLeg(a, 10, 11), groundLeg(a, 12, 13)]);
  });

  it("lists units in ascending id order whatever order they were queued in", () => {
    const rig = queueRig();
    const low = busyUnit(rig, 0, 3);
    const high = busyUnit(rig, 0, 5);
    rig.submit({ type: "move", unitIds: [high], x: 9, y: 9, queued: true });
    rig.submit({ type: "move", unitIds: [low], x: 8, y: 8, queued: true });
    expect(legsOf(rig, 0).map((leg) => leg.unit)).toEqual([low, high]);
  });

  it("names the target of a visible attack leg and drops one whose target is gone", () => {
    const rig = queueRig();
    const a = busyUnit(rig, 0, 3);
    const foe = rig.spawn("infantry", 1, 20, 20);
    rig.submit({ type: "attack", unitIds: [a], targetId: foe, queued: true });
    expect(legsOf(rig, 0)).toEqual([{ unit: a, x: 0, y: 0, target: foe }]);
    rig.sim.world.store.free(foe);
    expect(legsOf(rig, 0)).toEqual([]);
  });

  it("drops an attack leg whose target slot was reused by another entity", () => {
    const rig = queueRig();
    const a = busyUnit(rig, 0, 3);
    const foe = rig.spawn("infantry", 1, 20, 20);
    rig.submit({ type: "attack", unitIds: [a], targetId: foe, queued: true });
    rig.sim.world.store.free(foe);
    const reused = rig.spawn("infantry", 1, 22, 22);
    expect(reused).toBe(foe);
    expect(legsOf(rig, 0)).toEqual([]);
  });

  it("never names a target the viewer cannot see, alive or dead", () => {
    const rig = queueRig();
    const a = busyUnit(rig, 0, 3);
    const foe = rig.spawn("infantry", 1, 20, 20);
    rig.submit({ type: "attack", unitIds: [a], targetId: foe, queued: true });
    const fogged = new Set([a]);
    const whileAlive = legsOf(rig, 0, fogged);
    rig.sim.world.store.free(foe);
    expect(legsOf(rig, 0, fogged)).toEqual(whileAlive);
    expect(whileAlive).toEqual([]);
  });

  it("names the target once it is in the viewer's visible set", () => {
    const rig = queueRig();
    const a = busyUnit(rig, 0, 3);
    const foe = rig.spawn("infantry", 1, 20, 20);
    rig.submit({ type: "attack", unitIds: [a], targetId: foe, queued: true });
    expect(legsOf(rig, 0, new Set([a, foe]))).toEqual([{ unit: a, x: 0, y: 0, target: foe }]);
  });

  it("never sends the opponent's legs, and a plain order empties the list", () => {
    const rig = queueRig();
    const mine = busyUnit(rig, 0, 3);
    const theirs = busyUnit(rig, 1, 5);
    rig.submit({ type: "move", unitIds: [mine], x: 9, y: 9, queued: true });
    sendAs(rig, 1, { type: "move", unitIds: [theirs], x: 9, y: 9, queued: true });
    expect(legsOf(rig, 0).map((leg) => leg.unit)).toEqual([mine]);
    expect(legsOf(rig, 1).map((leg) => leg.unit)).toEqual([theirs]);
    rig.submit({ type: "move", unitIds: [mine], x: 2, y: 2 });
    expect(legsOf(rig, 0)).toEqual([]);
  });

  it("sends nothing to a viewer who is no player", () => {
    const rig = queueRig();
    const a = busyUnit(rig, 0, 3);
    rig.submit({ type: "move", unitIds: [a], x: 9, y: 9, queued: true });
    expect(legsOf(rig, 7)).toEqual([]);
    expect(legsOf(rig, -1)).toEqual([]);
  });
});
