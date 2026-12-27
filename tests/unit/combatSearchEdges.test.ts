import { describe, expect, it } from "vitest";
import { loadDamageMultipliers } from "../../src/data/damageMultipliers";
import { MAX_WEAPON_DAMAGE } from "../../src/data/limits";
import { combatRig, withWeapon } from "./support/combatFixture";

const YARD_HP = 3000;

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
