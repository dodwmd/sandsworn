import { rawGameContent } from "../../../src/data/content";
import { loadGameData } from "../../../src/data/loader";
import { createDefLookup } from "../../../src/sim/defs";
import { Order } from "../../../src/sim/orderState";
import type { Sim } from "../../../src/sim/tick";
import { spawnWildWyrm } from "../../../src/sim/wyrmSpawn";
import { createSimFromLevel } from "../../../src/worker/simFactory";
import { requireLevel, spawnShipped, withoutWyrms } from "../../unit/support/shippedData";

export const data = loadGameData(rawGameContent);
export const defs = createDefLookup(data);
export const HUMAN = 0;
export const ENEMY = 1;
export const SPOT = { x: 40, y: 40 };
export { Order };

const NO_STARTING_UNITS = { player: [], enemy: [] };

interface Tile {
  readonly x: number;
  readonly y: number;
}

export interface AutoAttackRig {
  readonly sim: Sim;
  tank(at: Tile): number;
  enemyInfantry(at: Tile): number;
  wyrm(at: Tile): number;
  hp(id: number): number;
  run(ticks: number): void;
  orderOf(id: number): number;
  wyrmIds(): number[];
}

export function autoAttackRig(): AutoAttackRig {
  const level = withoutWyrms(requireLevel(data, "level-01"));
  const quiet = { ...level, startingUnits: NO_STARTING_UNITS };
  const sim = createSimFromLevel(
    { type: "init", level: level.id, factions: ["meridian", "tessarine"], seed: 5 },
    quiet,
  );
  const wyrmDef = defs.unit("sandwyrm");
  if (!wyrmDef) throw new Error("sandwyrm missing");
  return {
    sim,
    tank: (at) => spawnShipped(sim, defs, "medium-tank", { owner: HUMAN, ...at }),
    enemyInfantry: (at) => spawnShipped(sim, defs, "infantry", { owner: ENEMY, ...at }),
    wyrm: (at) => spawnWildWyrm(sim.world, wyrmDef.index, at, wyrmDef.def.hp),
    hp: (id) => sim.world.store.hp[id],
    run: (ticks) => {
      for (let n = 0; n < ticks; n++) sim.step();
    },
    orderOf: (id) => sim.world.store.order[id],
    wyrmIds: () =>
      [...sim.world.store.alive()].filter((id) => sim.world.store.def[id] === wyrmDef.index),
  };
}
