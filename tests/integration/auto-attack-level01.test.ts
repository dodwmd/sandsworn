import { describe, expect, it } from "vitest";
import { fromInt } from "../../src/sim/fixed";
import { Order, autoAttackRig, data, HUMAN, SPOT } from "./support/autoAttackRig";

const FIRE_TICKS = 3;
const INFANTRY_HP = data.units.get("infantry")?.hp;
const WYRM = data.units.get("sandwyrm");
const WYRM_HP = WYRM?.hp ?? 0;
const WYRM_SUBMERGE_TICKS = WYRM?.wyrm?.submergeTicks ?? 0;

function nearby(dx: number): { x: number; y: number } {
  return { x: SPOT.x + dx, y: SPOT.y };
}

describe("auto-attack on level-01", () => {
  it("fires from an idle tank at an enemy unit in range", () => {
    const rig = autoAttackRig();
    rig.tank(SPOT);
    const enemy = rig.enemyInfantry(nearby(4));
    rig.run(FIRE_TICKS);
    expect(rig.hp(enemy)).toBeLessThan(INFANTRY_HP ?? 0);
  });

  it("fires from an idle tank at a wyrm in range", () => {
    const rig = autoAttackRig();
    rig.tank(SPOT);
    const wyrm = rig.wyrm(nearby(4));
    const before = rig.hp(wyrm);
    rig.run(FIRE_TICKS);
    expect(rig.sim.world.store.isAlive(wyrm)).toBe(true);
    expect(rig.hp(wyrm)).toBeLessThan(before);
  });

  it("fires while holding position and does not move", () => {
    const rig = autoAttackRig();
    const tank = rig.tank(SPOT);
    const enemy = rig.enemyInfantry(nearby(4));
    rig.sim.submit({ type: "holdPosition", unitIds: [tank] }, HUMAN);
    rig.run(FIRE_TICKS);
    expect(rig.orderOf(tank)).toBe(Order.Hold);
    expect(rig.hp(enemy)).toBeLessThan(INFANTRY_HP ?? 0);
    expect(rig.sim.world.store.x[tank]).toBe(fromInt(SPOT.x));
  });

  it("does not fire from a unit on an explicit move order", () => {
    const rig = autoAttackRig();
    const tank = rig.tank(SPOT);
    const enemy = rig.enemyInfantry(nearby(4));
    rig.sim.submit({ type: "move", unitIds: [tank], x: SPOT.x, y: SPOT.y + 20 }, HUMAN);
    rig.run(10);
    expect(rig.orderOf(tank)).toBe(Order.Move);
    expect(rig.hp(enemy)).toBe(INFANTRY_HP);
  });

  it("fires from an attack-moving tank at a wyrm without giving up the order", () => {
    const rig = autoAttackRig();
    const tank = rig.tank(SPOT);
    const wyrm = rig.wyrm(nearby(5));
    const before = rig.hp(wyrm);
    rig.sim.submit({ type: "attackMove", unitIds: [tank], x: SPOT.x + 20, y: SPOT.y }, HUMAN);
    rig.run(FIRE_TICKS);
    expect(rig.sim.world.store.isAlive(wyrm)).toBe(true);
    expect(rig.hp(wyrm)).toBeLessThan(before);
    expect(rig.orderOf(tank)).toBe(Order.AttackMove);
  });
});

describe("a wyrm killed on level-01", () => {
  it("resurfaces after the submerge delay with full hit points", () => {
    const rig = autoAttackRig();
    rig.tank(SPOT);
    const wyrm = rig.wyrm(nearby(4));
    rig.sim.world.store.hp[wyrm] = 1;
    rig.run(1);
    expect(rig.wyrmIds()).toEqual([]);
    rig.run(WYRM_SUBMERGE_TICKS + 1);
    const [risen] = rig.wyrmIds();
    expect(rig.wyrmIds()).toHaveLength(1);
    expect(rig.hp(risen)).toBe(WYRM_HP);
  });
});
