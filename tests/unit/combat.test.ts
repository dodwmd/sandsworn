import { describe, expect, it } from "vitest";
import { hashWorld } from "../../src/sim/hash";
import { Order } from "../../src/sim/orderState";
import { combatRig, eventsOf, withWeapon } from "./support/combatFixture";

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
    rig.spawn("infantry", 0, 10, 10);
    const friend = rig.spawn("infantry", 0, 12, 11);
    const neutral = rig.spawn("harvester", 0, 11, 13);
    rig.sim.world.store.owner[neutral] = -1;
    const alien = rig.spawn("infantry", 0, 9, 12);
    rig.sim.world.store.owner[alien] = -1;
    rig.run(25);
    expect([rig.hp(friend), rig.hp(neutral), rig.hp(alien)]).toEqual([80, 400, 80]);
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

  it("breaks an exact distance tie with the lowest id", () => {
    const rig = combatRig();
    const east = rig.spawn("infantry", 1, 8, 5);
    const west = rig.spawn("infantry", 1, 2, 5);
    rig.spawn("infantry", 0, 5, 5);
    rig.run(1);
    expect([rig.hp(east), rig.hp(west)]).toEqual([80 - 7, 80]);
  });
});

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
  });
});
