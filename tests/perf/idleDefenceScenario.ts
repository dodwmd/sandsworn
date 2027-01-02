import type { Sim } from "../../src/sim/tick";
import { newSim, place } from "../unit/support/idleRig";

const COLUMNS = 20;
const FOE_GAP_TILES = 9;
const SURVIVOR_HP = 1_000_000;

export function buildIdleDefenders(perSide: number): Sim {
  const sim = newSim(false);
  for (let i = 0; i < perSide; i++) {
    const at = { x: 2 + (i % COLUMNS), y: 2 + Math.floor(i / COLUMNS) };
    const own = place(sim, "medium-tank", 0, at);
    const foe = place(sim, "medium-tank", 1, {
      x: at.x,
      y: at.y + FOE_GAP_TILES + perSide / COLUMNS,
    });
    sim.world.store.hp[own] = SURVIVOR_HP;
    sim.world.store.hp[foe] = SURVIVOR_HP;
  }
  return sim;
}
