import type { Sim } from "../../src/sim/tick";
import { combatRig, withWeapon } from "../unit/support/combatFixture";

const ARMY_SIZE = 150;
const COLUMNS = 15;
const FOE_COLUMN_OFFSET = 15;
const FULL_CONTACT_COLUMNS = 25;
const SURVIVOR_HP = 1_000_000;

export function buildSkirmish(): Sim {
  const rig = combatRig();
  for (let i = 0; i < ARMY_SIZE; i++) {
    const row = 2 + Math.floor(i / COLUMNS);
    const column = 2 + (i % COLUMNS);
    const own = rig.spawn("infantry", 0, column, row);
    const foe = rig.spawn("scout-buggy", 1, column + FOE_COLUMN_OFFSET - 1, row);
    rig.sim.world.store.hp[own] = SURVIVOR_HP;
    rig.sim.world.store.hp[foe] = SURVIVOR_HP;
  }
  return rig.sim;
}

export function buildFullContact(perSide: number): Sim {
  const rig = combatRig(withWeapon("infantry", { cooldown: 1 }));
  for (let i = 0; i < perSide; i++) {
    const row = 2 + Math.floor(i / FULL_CONTACT_COLUMNS);
    const column = 2 + (i % FULL_CONTACT_COLUMNS);
    for (const owner of [0, 1]) {
      const id = rig.spawn("infantry", owner, column, row);
      rig.sim.world.store.hp[id] = SURVIVOR_HP;
    }
  }
  return rig.sim;
}
