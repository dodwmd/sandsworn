import { describe, expect, it } from "vitest";
import { loadDamageMultipliers } from "../../src/data/damageMultipliers";
import { MAX_HP, MAX_WEAPON_DAMAGE } from "../../src/data/limits";
import { combatRig, withStructure, withWeapon } from "./support/combatFixture";

const YARD_HP = 3000;

describe("combat search at the corners of a shipped structure", () => {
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

describe("range to a shipped 3x2 refinery at tile (10,10), squad range 4", () => {
  it.each([
    ["east, 3.5 tiles from the edge", 16, 10, true],
    ["east, 4.5 tiles", 17, 10, false],
    ["west, 3.5 tiles", 6, 10, true],
    ["west, 4.5 tiles", 5, 10, false],
    ["south, 3.5 tiles", 10, 15, true],
    ["south, 4.5 tiles", 10, 16, false],
    ["north, 3.5 tiles", 10, 6, true],
    ["north, 4.5 tiles", 10, 5, false],
  ])("a squad %s", (_label, tileX, tileY, hits) => {
    const rig = combatRig();
    const refinery = rig.spawn("refinery", 1, 10, 10);
    const before = rig.hp(refinery);
    rig.spawn("infantry", 0, tileX, tileY);
    rig.run(1);
    expect(rig.hp(refinery) < before).toBe(hits);
  });
});

describe("range from a 3x1 armed structure with range 2 tiles", () => {
  const gameData = withStructure("emplacement", {
    footprint: { w: 3, h: 1 },
    weapon: {
      damage: 25,
      damageType: "small-arms",
      range: 2000,
      cooldown: 20,
      targets: ["ground"],
    },
  });

  it.each([
    ["east, 1.5 tiles", 13, 10, true],
    ["east, 2.5 tiles", 14, 10, false],
    ["west, 1.5 tiles", 9, 10, true],
    ["west, 2.5 tiles", 8, 10, false],
    ["south, 1.5 tiles", 11, 12, true],
    ["south, 2.5 tiles", 11, 13, false],
    ["north, 1.5 tiles", 11, 8, true],
    ["north, 2.5 tiles", 11, 7, false],
  ])("a squad %s from the footprint edge", (_label, tileX, tileY, hits) => {
    const rig = combatRig(gameData);
    rig.spawn("emplacement", 0, 10, 10);
    const squad = rig.spawn("infantry", 1, tileX, tileY);
    rig.run(1);
    expect(rig.hp(squad) < 80).toBe(hits);
  });
});

const HALF = 32768;

describe("combat search with the shooter centre on the lattice near the corner diagonal", () => {
  it.each([
    ["south-east", 1037064, 1037599],
    ["north-west", 470264, 469729],
  ])("a shipped rifle squad centred %s of the yard hits it", (_label, centreX, centreY) => {
    const rig = combatRig();
    const yard = rig.spawn("yard", 1, 10, 10);
    const shooter = rig.spawn("infantry", 0, 4, 4);
    rig.sim.world.store.x[shooter] = centreX - HALF;
    rig.sim.world.store.y[shooter] = centreY - HALF;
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

  it("kills a target holding the maximum hit points with a clamped sum", () => {
    const rig = combatRig(
      withWeapon("infantry", { damage: MAX_WEAPON_DAMAGE }),
      undefined,
      strongest,
    );
    for (let shooter = 0; shooter < 300; shooter++) rig.spawn("infantry", 0, 3, 3);
    const target = rig.spawn("harvester", 1, 5, 4);
    rig.sim.world.store.hp[target] = MAX_HP;
    rig.run(1);
    expect(rig.sim.world.store.isAlive(target)).toBe(false);
  });

  it("applies a single hit above 1000 in full to a high-hit-point target", () => {
    const rig = combatRig(withWeapon("infantry", { damage: 5000 }), undefined, strongest);
    rig.spawn("infantry", 0, 3, 3);
    const target = rig.spawn("harvester", 1, 5, 4);
    rig.sim.world.store.hp[target] = MAX_HP;
    rig.run(1);
    expect(rig.hp(target)).toBe(MAX_HP - 50_000);
  });
});
