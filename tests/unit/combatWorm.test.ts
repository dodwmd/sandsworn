import { describe, expect, it } from "vitest";
import { combatRig, withWeapon } from "./support/combatFixture";

const WYRM_HP = 3000;

describe("combat against a sandwyrm", () => {
  it("never hits it, even with a weapon that lists every target category", () => {
    const rig = combatRig(
      withWeapon("infantry", { targets: ["ground", "air", "structure"], damage: 500 }),
    );
    const wyrm = rig.spawn("sandwyrm", 1, 5, 4);
    rig.spawn("infantry", 0, 4, 4);
    rig.run(3);
    expect(rig.hp(wyrm)).toBe(WYRM_HP);
  });
});
