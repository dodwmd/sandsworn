import { describe, expect, it } from "vitest";
import { Outcome } from "../../src/sim/battle";
import { validateCommand } from "../../src/sim/validation";
import { Order } from "../../src/sim/orderState";
import { combatRig, eventsOf, withWeapon } from "./support/combatFixture";

const START_HP = 80;
const NOT_CARRIED = -1;
const NO_TARGET = -1;
const RIFLE_COOLDOWN = 12;

type Rig = ReturnType<typeof combatRig>;

function rigWithCarrierId(padded: boolean, gameData?: Parameters<typeof combatRig>[0]): Rig {
  const rig = combatRig(gameData);
  if (padded) rig.spawn("harvester", 0, 30, 30);
  return rig;
}

const CARRIER_IDS = [
  ["id 0", false],
  ["a non-zero id", true],
] as const;

function carry(rig: Rig, cargo: number, lifter: number): void {
  rig.sim.world.store.carriedBy[cargo] = lifter;
}

describe.each(CARRIER_IDS)("combat and carried units, carrier with %s", (_name, padded) => {
  it("a carried unit does not fire", () => {
    const rig = rigWithCarrierId(padded);
    const lifter = rig.spawn("lifter", 0, 3, 3);
    const shooter = rig.spawn("infantry", 0, 4, 4);
    const enemy = rig.spawn("infantry", 1, 6, 4);
    carry(rig, shooter, lifter);
    rig.run(1);
    expect(rig.hp(enemy)).toBe(START_HP);
  });

  it("a carried unit is not hit by a ground weapon in range", () => {
    const rig = rigWithCarrierId(padded);
    const lifter = rig.spawn("lifter", 0, 20, 20);
    const cargo = rig.spawn("infantry", 0, 6, 4);
    rig.spawn("infantry", 1, 4, 4);
    carry(rig, cargo, lifter);
    rig.run(1);
    expect(rig.hp(cargo)).toBe(START_HP);
  });

  it("auto-acquire skips a nearer carried unit and takes the farther free one", () => {
    const rig = rigWithCarrierId(padded);
    const lifter = rig.spawn("lifter", 0, 20, 20);
    const carried = rig.spawn("infantry", 0, 5, 4);
    const free = rig.spawn("infantry", 0, 7, 4);
    rig.spawn("infantry", 1, 4, 4);
    carry(rig, carried, lifter);
    rig.run(1);
    expect([rig.hp(carried), rig.hp(free) < START_HP]).toEqual([START_HP, true]);
  });

  it("an attack order against a carried unit is dropped and the shooter goes idle", () => {
    const rig = rigWithCarrierId(padded);
    const lifter = rig.spawn("lifter", 0, 20, 20);
    const shooter = rig.spawn("infantry", 1, 4, 4);
    const cargo = rig.spawn("infantry", 0, 5, 4);
    carry(rig, cargo, lifter);
    const { store } = rig.sim.world;
    store.order[shooter] = Order.Attack;
    store.targetId[shooter] = cargo;
    rig.run(1);
    expect([rig.hp(cargo), store.order[shooter], store.targetId[shooter]]).toEqual([
      START_HP,
      Order.Idle,
      NO_TARGET,
    ]);
  });
});

describe("combat cooldown of a carried unit", () => {
  it("is frozen while carried and resumes with the same remaining ticks when dropped", () => {
    const rig = rigWithCarrierId(true);
    const lifter = rig.spawn("lifter", 0, 20, 20);
    const shooter = rig.spawn("infantry", 0, 4, 4);
    rig.spawn("infantry", 1, 6, 4);
    rig.run(1);
    const { store } = rig.sim.world;
    expect(store.cooldown[shooter]).toBe(RIFLE_COOLDOWN);
    rig.run(2);
    const remaining = store.cooldown[shooter];
    carry(rig, shooter, lifter);
    rig.run(4);
    expect(store.cooldown[shooter]).toBe(remaining);
    store.carriedBy[shooter] = NOT_CARRIED;
    rig.run(1);
    expect(store.cooldown[shooter]).toBe(remaining - 1);
  });
});

describe("combat with other cases", () => {
  it("a flying lifter is hit only by a weapon that lists air", () => {
    const ground = combatRig();
    const groundLifter = ground.spawn("lifter", 1, 5, 4);
    ground.spawn("infantry", 0, 4, 4);
    ground.run(1);
    const antiAir = combatRig(withWeapon("infantry", { targets: ["ground", "structure", "air"] }));
    const airLifter = antiAir.spawn("lifter", 1, 5, 4);
    antiAir.spawn("infantry", 0, 4, 4);
    antiAir.run(1);
    expect([ground.hp(groundLifter), antiAir.hp(airLifter) < 250]).toEqual([250, true]);
  });

  it("a destroyed lifter takes its cargo with it, one unitDied each", () => {
    const rig = rigWithCarrierId(
      true,
      withWeapon("infantry", { targets: ["ground", "air"], damage: 1000 }),
    );
    const lifter = rig.spawn("lifter", 1, 5, 4);
    const cargo = rig.spawn("infantry", 1, 20, 20);
    rig.spawn("infantry", 0, 4, 4);
    carry(rig, cargo, lifter);
    const died = eventsOf(rig.run(1), "unitDied").flatMap((event) =>
      "id" in event ? [event.id] : [],
    );
    expect(new Set(died)).toEqual(new Set([lifter, cargo]));
    expect(died).toHaveLength(2);
  });
});

describe("victory when the only units are carried", () => {
  it("defeats a side whose last structure falls, although its squad is aloft in a lifter", () => {
    const rig = rigWithCarrierId(true);
    const lifter = rig.spawn("lifter", 0, 20, 20);
    const squad = rig.spawn("infantry", 0, 8, 8);
    const yard = rig.spawn("yard", 0, 2, 2);
    rig.spawn("yard", 1, 25, 25);
    carry(rig, squad, lifter);
    rig.sim.world.store.hp[yard] = 1;
    rig.spawn("infantry", 1, 4, 3);
    rig.run(2);
    expect(rig.sim.world.battle.outcome).toBe(Outcome.Defeat);
  });
});

describe.each(CARRIER_IDS)("commands aimed at carried units, carrier with %s", (_name, padded) => {
  it("rejects an attack command whose target is carried", () => {
    const rig = rigWithCarrierId(padded);
    const lifter = rig.spawn("lifter", 1, 20, 20);
    const cargo = rig.spawn("infantry", 1, 21, 21);
    const attacker = rig.spawn("infantry", 0, 4, 4);
    carry(rig, cargo, lifter);
    expect(
      validateCommand(rig.sim.world, { type: "attack", unitIds: [attacker], targetId: cargo }, 0),
    ).toEqual({ reason: "invalidTarget" });
  });

  it("accepts an attack command on the lifter itself", () => {
    const rig = rigWithCarrierId(padded);
    const lifter = rig.spawn("lifter", 1, 20, 20);
    const attacker = rig.spawn("infantry", 0, 4, 4);
    expect(
      validateCommand(rig.sim.world, { type: "attack", unitIds: [attacker], targetId: lifter }, 0),
    ).toEqual({ command: { type: "attack", unitIds: [attacker], targetId: lifter } });
  });

  it("drops the carried unit from a group command and keeps the free ones", () => {
    const rig = rigWithCarrierId(padded);
    const lifter = rig.spawn("lifter", 0, 20, 20);
    const carried = rig.spawn("infantry", 0, 5, 5);
    const free = rig.spawn("infantry", 0, 6, 6);
    const enemy = rig.spawn("infantry", 1, 9, 9);
    carry(rig, carried, lifter);
    expect(
      validateCommand(
        rig.sim.world,
        { type: "attack", unitIds: [free, carried], targetId: enemy },
        0,
      ),
    ).toEqual({ command: { type: "attack", unitIds: [free], targetId: enemy } });
  });
});
