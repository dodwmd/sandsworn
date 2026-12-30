import { describe, expect, it } from "vitest";
import { combatTable, hitDamage } from "../../src/sim/combatTable";
import { Order } from "../../src/sim/orderState";
import { combatRig, data, defs, eventsOf, multipliers, withWeapon } from "./support/combatFixture";

const wyrmEntry = defs.unit("sandwyrm");
const tankEntry = defs.unit("medium-tank");
if (!wyrmEntry?.def.wyrm || !tankEntry) throw new Error("shipped wyrm or tank missing");
const WYRM_HP = wyrmEntry.def.hp;
const SUBMERGE_TICKS = wyrmEntry.def.wyrm.submergeTicks;
const TANK_HIT = hitDamage(combatTable(data, multipliers), tankEntry.index, wyrmEntry.index);

describe("combat against a sandwyrm", () => {
  it("hits a wild wyrm by the weapon's scaled damage", () => {
    const rig = combatRig();
    rig.spawn("medium-tank", 0, 4, 4);
    const wyrm = rig.spawn("sandwyrm", -1, 7, 4);
    rig.run(1);
    expect(TANK_HIT).toBeGreaterThan(0);
    expect(rig.hp(wyrm)).toBe(WYRM_HP - TANK_HIT);
  });

  it("does not hit a wyrm out of range", () => {
    const rig = combatRig();
    rig.spawn("medium-tank", 0, 4, 4);
    const wyrm = rig.spawn("sandwyrm", -1, 20, 4);
    rig.run(3);
    expect(rig.hp(wyrm)).toBe(WYRM_HP);
  });

  it("does not hit a wyrm with a weapon that cannot target ground", () => {
    const rig = combatRig(withWeapon("infantry", { targets: ["air", "structure"] }));
    const wyrm = rig.spawn("sandwyrm", -1, 6, 4);
    rig.spawn("infantry", 0, 4, 4);
    rig.run(3);
    expect(rig.hp(wyrm)).toBe(WYRM_HP);
  });

  it("leaves an attack order in place against a wyrm", () => {
    const rig = combatRig();
    const shooter = rig.spawn("infantry", 0, 5, 5);
    const wyrm = rig.spawn("sandwyrm", -1, 7, 5);
    rig.sim.submit({ type: "attack", unitIds: [shooter], targetId: wyrm }, 0);
    rig.run(1);
    expect(rig.sim.world.store.order[shooter]).toBe(Order.Attack);
    expect(rig.hp(wyrm)).toBeLessThan(WYRM_HP);
  });

  it("sinks a killed wyrm for the submerge delay with full hit points", () => {
    const rig = combatRig();
    rig.spawn("medium-tank", 0, 4, 4);
    const wyrm = rig.spawn("sandwyrm", -1, 7, 4);
    rig.sim.world.store.hp[wyrm] = 1;
    const startTick = rig.sim.world.tick;
    const events = rig.run(1);
    const { submerged, store } = rig.sim.world;
    expect(store.isAlive(wyrm)).toBe(false);
    expect(eventsOf(events, "unitDied")).toEqual([
      { type: "unitDied", id: wyrm, owner: -1, x: 7, y: 4 },
    ]);
    expect(submerged).toEqual([
      {
        def: wyrmEntry.index,
        hp: WYRM_HP,
        tileX: 7,
        tileY: 4,
        resurfaceTick: startTick + SUBMERGE_TICKS,
      },
    ]);
  });

  it("reports each shot with both centres in tiles", () => {
    const rig = combatRig();
    const tank = rig.spawn("medium-tank", 0, 4, 6);
    rig.spawn("sandwyrm", -1, 6, 3);
    expect(eventsOf(rig.run(1), "unitFired")).toEqual([
      { type: "unitFired", id: tank, owner: 0, x: 4.5, y: 6.5, targetX: 6.5, targetY: 3.5 },
    ]);
  });

  it("lets the second seat hit a wyrm too", () => {
    const rig = combatRig();
    rig.spawn("medium-tank", 1, 4, 4);
    const wyrm = rig.spawn("sandwyrm", -1, 7, 4);
    rig.run(1);
    expect(rig.hp(wyrm)).toBe(WYRM_HP - TANK_HIT);
  });
});
