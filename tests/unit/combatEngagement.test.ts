import { describe, expect, it } from "vitest";
import { createBattleState, DEFAULT_HOME_RADIUS } from "../../src/sim/battle";
import { noteEngagement } from "../../src/sim/engagement";
import { combatRig } from "./support/combatFixture";

const ATTACKER = 0;
const DEFENDER = 1;
const NEUTRAL = -1;
const RIFLE_REACH = 3;
const INFANTRY_HP = 80;
const HOME = 14;

function homeRig(): ReturnType<typeof combatRig> {
  const rig = combatRig();
  rig.sim.world.battle.homeRadius = HOME;
  return rig;
}

describe("the home radius", () => {
  it("defaults to 12 tiles until a level sets it", () => {
    expect(DEFAULT_HOME_RADIUS).toBe(12);
    expect(createBattleState(2).homeRadius).toBe(12);
  });
});

describe("engagement: damage dealt to a seat at its home", () => {
  it("latches the seat whose structure was hit, and not the attacker", () => {
    const rig = homeRig();
    rig.spawn("yard", DEFENDER, 10, 10);
    rig.spawn("infantry", ATTACKER, 6, 11);
    expect(rig.sim.world.battle.engaged[DEFENDER]).toBe(0);
    rig.run(1);
    expect(rig.sim.world.battle.engaged[DEFENDER]).toBe(1);
    expect(rig.sim.world.battle.engaged[ATTACKER]).toBe(0);
  });

  it("latches the seat whose unit is hit exactly the home radius from its structures", () => {
    const rig = homeRig();
    rig.spawn("yard", DEFENDER, 2, 2);
    const near = 2 + HOME;
    const victim = rig.spawn("infantry", DEFENDER, near, 2);
    rig.spawn("infantry", ATTACKER, near + RIFLE_REACH, 2);
    rig.run(1);
    expect(rig.hp(victim)).toBeLessThan(INFANTRY_HP);
    expect(rig.sim.world.battle.engaged[DEFENDER]).toBe(1);
  });

  it("ignores a unit hit one tile beyond the home radius", () => {
    const rig = homeRig();
    rig.spawn("yard", DEFENDER, 2, 2);
    const far = 2 + HOME + 1;
    const victim = rig.spawn("infantry", DEFENDER, far, 2);
    rig.spawn("infantry", ATTACKER, far + RIFLE_REACH, 2);
    rig.run(1);
    expect(rig.hp(victim)).toBeLessThan(INFANTRY_HP);
    expect(rig.sim.world.battle.engaged[DEFENDER]).toBe(0);
  });

  it("does not latch the defender whose turret-like unit shoots an intruder at its home", () => {
    const rig = homeRig();
    rig.spawn("yard", DEFENDER, 2, 2);
    const near = 2 + HOME;
    rig.spawn("infantry", ATTACKER, near, 2);
    rig.spawn("infantry", DEFENDER, near + RIFLE_REACH, 2);
    rig.run(1);
    expect(rig.sim.world.battle.engaged[DEFENDER]).toBe(0);
  });
});

describe("engagement ignores anything neutral", () => {
  function pair(attackerSeat: number, victimSeat: number): ReturnType<typeof combatRig> {
    const rig = homeRig();
    rig.spawn("yard", DEFENDER, 2, 2);
    rig.spawn("yard", ATTACKER, 20, 20);
    const attacker = rig.spawn("infantry", attackerSeat, 4, 2);
    const victim = rig.spawn("infantry", victimSeat, 5, 2);
    noteEngagement(rig.sim.world, attacker, victim);
    return rig;
  }

  it("does not latch a seat for a neutral victim near its structures", () => {
    const rig = pair(DEFENDER, NEUTRAL);
    expect([...rig.sim.world.battle.engaged]).toEqual([0, 0]);
  });

  it("does not latch a seat for a neutral attacker near its structures", () => {
    const rig = pair(NEUTRAL, DEFENDER);
    expect([...rig.sim.world.battle.engaged]).toEqual([0, 0]);
  });

  it("does not latch a player unit shooting a neutral target near its own base", () => {
    const rig = homeRig();
    rig.spawn("yard", ATTACKER, 2, 2);
    const attacker = rig.spawn("infantry", ATTACKER, 4, 2);
    const wyrmLike = rig.spawn("infantry", NEUTRAL, 5, 2);
    noteEngagement(rig.sim.world, attacker, wyrmLike);
    expect([...rig.sim.world.battle.engaged]).toEqual([0, 0]);
  });

  it("does not latch a victim that stands near only the attacker's structures", () => {
    const rig = homeRig();
    rig.spawn("yard", DEFENDER, 60, 60);
    rig.spawn("yard", ATTACKER, 2, 2);
    const attacker = rig.spawn("infantry", ATTACKER, 4, 2);
    const victim = rig.spawn("infantry", DEFENDER, 5, 2);
    noteEngagement(rig.sim.world, attacker, victim);
    expect([...rig.sim.world.battle.engaged]).toEqual([0, 0]);
  });

  it("latches for a real seat-on-seat hit through the same entry point", () => {
    const rig = pair(ATTACKER, DEFENDER);
    expect([...rig.sim.world.battle.engaged]).toEqual([0, 1]);
  });

  it("does not latch a seat that hits itself", () => {
    const rig = pair(DEFENDER, DEFENDER);
    expect([...rig.sim.world.battle.engaged]).toEqual([0, 0]);
  });
});
