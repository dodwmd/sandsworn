import { describe, expect, it } from "vitest";
import { HOME_RADIUS } from "../../src/sim/battle";
import { combatRig } from "./support/combatFixture";

const ATTACKER = 0;
const DEFENDER = 1;
const RIFLE_REACH = 3;
const INFANTRY_HP = 80;

describe("engagement at a seat's home", () => {
  it("latches the seat whose structure was hit, and not the attacker", () => {
    const rig = combatRig();
    rig.spawn("yard", DEFENDER, 10, 10);
    rig.spawn("infantry", ATTACKER, 6, 11);
    expect(rig.sim.world.battle.engaged[DEFENDER]).toBe(0);
    rig.run(1);
    expect(rig.sim.world.battle.engaged[DEFENDER]).toBe(1);
    expect(rig.sim.world.battle.engaged[ATTACKER]).toBe(0);
  });

  it("latches the seat whose unit is hit exactly the home radius from its structures", () => {
    const rig = combatRig();
    rig.spawn("yard", DEFENDER, 2, 2);
    const near = 2 + HOME_RADIUS;
    const victim = rig.spawn("infantry", DEFENDER, near, 2);
    rig.spawn("infantry", ATTACKER, near + RIFLE_REACH, 2);
    rig.run(1);
    expect(rig.hp(victim)).toBeLessThan(INFANTRY_HP);
    expect(rig.sim.world.battle.engaged[DEFENDER]).toBe(1);
  });

  it("ignores a unit hit one tile beyond the home radius", () => {
    const rig = combatRig();
    rig.spawn("yard", DEFENDER, 2, 2);
    const far = 2 + HOME_RADIUS + 1;
    const victim = rig.spawn("infantry", DEFENDER, far, 2);
    rig.spawn("infantry", ATTACKER, far + RIFLE_REACH, 2);
    rig.run(1);
    expect(rig.hp(victim)).toBeLessThan(INFANTRY_HP);
    expect(rig.sim.world.battle.engaged[DEFENDER]).toBe(0);
  });

  it("latches a seat whose defender hits an intruder near its structures", () => {
    const rig = combatRig();
    rig.spawn("yard", DEFENDER, 2, 2);
    const near = 2 + HOME_RADIUS;
    rig.spawn("infantry", ATTACKER, near, 2);
    rig.spawn("infantry", DEFENDER, near + RIFLE_REACH, 2);
    rig.run(1);
    expect(rig.sim.world.battle.engaged[DEFENDER]).toBe(1);
  });

  it("does not latch a seat that hits a unit far from its structures", () => {
    const rig = combatRig();
    rig.spawn("yard", DEFENDER, 2, 2);
    const far = 2 + HOME_RADIUS + 1;
    rig.spawn("infantry", ATTACKER, far, 2);
    rig.spawn("infantry", DEFENDER, far + RIFLE_REACH, 2);
    rig.run(1);
    expect(rig.sim.world.battle.engaged[DEFENDER]).toBe(0);
  });
});
