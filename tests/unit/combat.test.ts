import { describe, expect, it } from "vitest";
import { loadDamageMultipliers } from "../../src/data/damageMultipliers";
import { MAX_WEAPON_DAMAGE } from "../../src/data/limits";
import { combatRig, eventsOf, playerOf, withWeapon } from "./support/combatFixture";

const YARD_HP = 3000;

describe("combat range", () => {
  it("fires at an enemy inside range", () => {
    const rig = combatRig();
    rig.spawn("infantry", 0, 2, 3);
    const enemy = rig.spawn("infantry", 1, 5, 5);
    rig.run(1);
    expect(rig.hp(enemy)).toBe(80 - 7);
  });

  it("does not fire at an enemy beyond range", () => {
    const rig = combatRig();
    rig.spawn("infantry", 0, 2, 3);
    const enemy = rig.spawn("infantry", 1, 7, 5);
    rig.run(5);
    expect(rig.hp(enemy)).toBe(80);
  });

  it("fires at exactly the range and not one thousandth beyond", () => {
    const exact = combatRig(withWeapon("infantry", { range: 4500 }));
    exact.spawn("infantry", 0, 7, 3);
    const inRange = exact.spawn("infantry", 1, 2, 3);
    exact.run(1);
    const short = combatRig(withWeapon("infantry", { range: 4499 }));
    short.spawn("infantry", 0, 7, 3);
    const outOfRange = short.spawn("infantry", 1, 2, 3);
    short.run(1);
    expect([exact.hp(inRange), short.hp(outOfRange)]).toEqual([80 - 7, 80]);
  });
});

describe("combat range to a structure footprint", () => {
  it.each([
    ["west edge", 6, 11, true],
    ["west edge, one tile further", 5, 11, false],
    ["north edge", 11, 6, true],
    ["north edge, one tile further", 11, 5, false],
    ["east edge", 16, 12, true],
    ["east edge, one tile further", 17, 12, false],
    ["south edge", 12, 16, true],
    ["south edge, one tile further", 12, 17, false],
  ])("a rifle squad at the %s", (_label, x, y, hits) => {
    const rig = combatRig();
    const yard = rig.spawn("yard", 1, 10, 10);
    rig.spawn("infantry", 0, x, y);
    rig.run(1);
    expect(rig.hp(yard)).toBe(hits ? YARD_HP - 1 : YARD_HP);
  });
});

describe("combat range from and to footprints", () => {
  it.each([
    ["east", 20, 10, 80 - 22],
    ["east, one tile further", 21, 10, 80],
    ["south", 10, 20, 80 - 22],
    ["south, one tile further", 10, 21, 80],
  ])("a 2x2 battery reaches a rifle squad %s", (_label, x, y, expected) => {
    const rig = combatRig();
    rig.spawn("meridian-bastion-battery", 0, 10, 10);
    const squad = rig.spawn("infantry", 1, x, y);
    rig.run(1);
    expect(rig.hp(squad)).toBe(expected);
  });

  it.each([
    [4950, YARD_HP - 1],
    [4949, YARD_HP],
  ])("with range %i a diagonal shot at a yard corner leaves it at %i", (range, expected) => {
    const rig = combatRig(withWeapon("infantry", { range }));
    const yard = rig.spawn("yard", 1, 10, 10);
    rig.spawn("infantry", 0, 16, 16);
    rig.run(1);
    expect(rig.hp(yard)).toBe(expected);
  });

  it("reaches the corner of a large footprint from a diagonal", () => {
    const rig = combatRig(withWeapon("infantry", { range: 6000 }));
    const yard = rig.spawn("yard", 1, 10, 10);
    rig.spawn("infantry", 0, 16, 16);
    rig.run(1);
    expect(rig.hp(yard)).toBe(YARD_HP - 1);
  });
});

describe("combat search edge cases found by QA", () => {
  it.each([
    ["south-east of the yard, corner in reach", 1003869, 1005256],
    ["north-west of the yard, top-left corner in reach", 437923, 436536],
  ])("a shipped rifle squad %s hits the shipped yard", (_label, x, y) => {
    const rig = combatRig();
    const yard = rig.spawn("yard", 1, 10, 10);
    const shooter = rig.spawn("infantry", 0, 4, 4);
    rig.sim.world.store.x[shooter] = x;
    rig.sim.world.store.y[shooter] = y;
    rig.run(1);
    expect(rig.hp(yard)).toBeLessThan(YARD_HP);
  });
});

describe("combat damage sum", () => {
  const strongest = loadDamageMultipliers({
    "small-arms": { light: 10000, heavy: 10000, fortified: 10000 },
    "armour-piercing": { light: 10000, heavy: 10000, fortified: 10000 },
    explosive: { light: 10000, heavy: 10000, fortified: 10000 },
  });

  it("never turns many maximum hits on one target into healing", () => {
    const rig = combatRig(
      withWeapon("infantry", { damage: MAX_WEAPON_DAMAGE }),
      undefined,
      strongest,
    );
    for (let shooter = 0; shooter < 300; shooter++) rig.spawn("infantry", 0, 3, 3);
    const target = rig.spawn("harvester", 1, 5, 4);
    rig.run(1);
    expect(rig.sim.world.store.isAlive(target)).toBe(false);
  });
});

describe("combat unarmed entities", () => {
  it("leaves the cooldown column of an unarmed unit to its owner system", () => {
    const rig = combatRig();
    const harvester = rig.spawn("harvester", 0, 10, 10);
    rig.sim.world.store.cooldown[harvester] = 5;
    rig.run(1);
    expect(rig.sim.world.store.cooldown[harvester]).toBe(5);
  });
});

describe("combat cooldown", () => {
  it("fires once per cooldown period", () => {
    const rig = combatRig();
    rig.spawn("infantry", 0, 4, 6);
    const harvester = rig.spawn("harvester", 1, 6, 6);
    const seen = Array.from({ length: 14 }, () => {
      rig.run(1);
      return rig.hp(harvester);
    });
    expect(seen).toEqual([...Array<number>(12).fill(397), 394, 394]);
  });

  it("keeps the cooldown per unit", () => {
    const rig = combatRig();
    rig.spawn("infantry", 0, 4, 6);
    const harvester = rig.spawn("harvester", 1, 6, 7);
    rig.run(1);
    rig.spawn("infantry", 0, 4, 8);
    rig.run(1);
    expect(rig.hp(harvester)).toBe(394);
  });

  it("does not spend the cooldown when nothing is in range", () => {
    const rig = combatRig();
    const shooter = rig.spawn("infantry", 0, 4, 6);
    rig.run(20);
    expect(rig.sim.world.store.cooldown[shooter]).toBe(0);
    const harvester = rig.spawn("harvester", 1, 6, 6);
    rig.run(1);
    expect(rig.hp(harvester)).toBe(397);
  });
});

describe("combat damage by armour class", () => {
  it.each([
    ["infantry", "infantry", 7],
    ["infantry", "harvester", 3],
    ["infantry", "yard", 1],
    ["medium-tank", "infantry", 22],
    ["medium-tank", "harvester", 56],
    ["medium-tank", "yard", 33],
    ["artillery", "infantry", 225],
    ["artillery", "harvester", 150],
    ["artillery", "yard", 300],
  ])("%s hits %s for the table-scaled damage", (attacker, target, expected) => {
    const rig = combatRig();
    rig.spawn(attacker, 0, 4, 6);
    const victim = rig.spawn(target, 1, 6, 6);
    rig.sim.world.store.hp[victim] = 1000;
    const before = rig.hp(victim);
    rig.run(1);
    expect(before - rig.hp(victim)).toBe(expected);
  });
});

describe("combat kills", () => {
  it("removes a destroyed unit and emits unitDied once", () => {
    const rig = combatRig();
    rig.spawn("infantry", 0, 4, 6);
    const enemy = rig.spawn("infantry", 1, 6, 6);
    rig.sim.world.store.hp[enemy] = 7;
    const events = rig.run(1);
    expect(rig.sim.world.store.isAlive(enemy)).toBe(false);
    expect(eventsOf(events, "unitDied")).toEqual([{ type: "unitDied", id: enemy }]);
  });

  it("keeps a unit alive on one hit point", () => {
    const rig = combatRig();
    rig.spawn("infantry", 0, 4, 6);
    const enemy = rig.spawn("infantry", 1, 6, 6);
    rig.sim.world.store.hp[enemy] = 8;
    rig.run(1);
    expect(rig.hp(enemy)).toBe(1);
    expect(rig.sim.world.store.isAlive(enemy)).toBe(true);
  });

  it("emits structureDestroyed for a structure", () => {
    const rig = combatRig();
    rig.spawn("infantry", 0, 6, 11);
    const yard = rig.spawn("yard", 1, 10, 10);
    rig.spawn("barracks", 1, 20, 20);
    rig.sim.world.store.hp[yard] = 1;
    const events = rig.run(1);
    expect(eventsOf(events, "structureDestroyed")).toEqual([
      { type: "structureDestroyed", id: yard },
    ]);
    expect(eventsOf(events, "unitDied")).toEqual([]);
  });

  it("lets two units kill each other in the same tick", () => {
    const rig = combatRig();
    const first = rig.spawn("infantry", 0, 4, 6);
    const second = rig.spawn("infantry", 1, 6, 6);
    rig.sim.world.store.hp[first] = 7;
    rig.sim.world.store.hp[second] = 7;
    const events = rig.run(1);
    expect(eventsOf(events, "unitDied")).toEqual([
      { type: "unitDied", id: first },
      { type: "unitDied", id: second },
    ]);
  });

  it("sums the damage of several shooters in one tick", () => {
    const rig = combatRig();
    rig.spawn("infantry", 0, 4, 6);
    rig.spawn("infantry", 0, 4, 8);
    rig.spawn("scout-buggy", 0, 3, 7);
    const target = rig.spawn("infantry", 1, 6, 7);
    rig.run(1);
    expect(rig.hp(target)).toBe(80 - 7 - 7 - 10);
  });

  it("kills a far unit with artillery from a distant spatial cell", () => {
    const rig = combatRig();
    rig.spawn("artillery", 0, 3, 3);
    const enemy = rig.spawn("infantry", 1, 14, 5);
    const events = rig.run(1);
    expect(eventsOf(events, "unitDied")).toEqual([{ type: "unitDied", id: enemy }]);
  });
});

describe("combat target filter", () => {
  it("does not shoot a structure with a ground and air weapon", () => {
    const rig = combatRig();
    rig.spawn("emplacement", 0, 10, 10);
    const barracks = rig.spawn("barracks", 1, 12, 11);
    rig.run(25);
    expect(rig.hp(barracks)).toBe(1000);
  });

  it("shoots air with a weapon that lists air", () => {
    const rig = combatRig();
    rig.spawn("emplacement", 0, 10, 10);
    const lifter = rig.spawn("lifter", 1, 13, 11);
    rig.run(1);
    expect(rig.hp(lifter)).toBe(250 - 31);
  });

  it("does not shoot air with a ground and structure weapon", () => {
    const rig = combatRig();
    rig.spawn("infantry", 0, 10, 10);
    const lifter = rig.spawn("lifter", 1, 12, 11);
    rig.run(5);
    expect(rig.hp(lifter)).toBe(250);
  });

  it("never targets a sandwyrm, even one owned by an enemy player", () => {
    const rig = combatRig();
    rig.spawn("medium-tank", 0, 10, 10);
    const wyrm = rig.spawn("sandwyrm", 1, 12, 11);
    rig.run(10);
    expect(rig.hp(wyrm)).toBe(3000);
  });

  it("does not attack its own side or neutral entities", () => {
    const rig = combatRig();
    const guard = rig.spawn("infantry", 0, 10, 10);
    const friend = rig.spawn("infantry", 0, 12, 11);
    const neutral = rig.spawn("harvester", 0, 11, 13);
    rig.sim.world.store.owner[neutral] = -1;
    const alien = rig.spawn("infantry", 0, 9, 12);
    rig.sim.world.store.owner[alien] = -1;
    rig.run(25);
    const survivors = [guard, friend, neutral, alien].map((id) => rig.hp(id));
    expect(survivors).toEqual([80, 80, 400, 80]);
  });
});

describe("combat targeting rules", () => {
  it("picks the nearest enemy", () => {
    const rig = combatRig();
    const far = rig.spawn("infantry", 1, 9, 5);
    const near = rig.spawn("infantry", 1, 7, 5);
    rig.spawn("infantry", 0, 5, 5);
    rig.run(1);
    expect([rig.hp(far), rig.hp(near)]).toEqual([80, 80 - 7]);
  });

  it("breaks a tie between two other sides with the lowest id, whatever the side order", () => {
    const rig = combatRig(undefined, [playerOf(0, false), playerOf(1, true), playerOf(2, true)]);
    const east = rig.spawn("infantry", 2, 8, 5);
    const west = rig.spawn("infantry", 1, 2, 5);
    rig.spawn("infantry", 0, 5, 5);
    rig.run(1);
    expect([rig.hp(east), rig.hp(west)]).toEqual([80 - 7, 80]);
  });

  it("picks the nearer of two other sides", () => {
    const rig = combatRig(undefined, [playerOf(0, false), playerOf(1, true), playerOf(2, true)]);
    const far = rig.spawn("harvester", 1, 9, 5);
    const near = rig.spawn("harvester", 2, 7, 5);
    rig.spawn("infantry", 0, 5, 5);
    rig.run(1);
    expect([rig.hp(far), rig.hp(near)]).toEqual([400, 397]);
  });

  it("breaks an exact distance tie with the lowest id", () => {
    const rig = combatRig();
    const east = rig.spawn("infantry", 1, 8, 5);
    const west = rig.spawn("infantry", 1, 2, 5);
    rig.spawn("infantry", 0, 5, 5);
    rig.run(1);
    expect([rig.hp(east), rig.hp(west)]).toEqual([80 - 7, 80]);
  });
});
