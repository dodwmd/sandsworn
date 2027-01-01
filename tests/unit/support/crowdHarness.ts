import factions from "../../../src/data/factions.json";
import levels from "../../../src/data/levels/level-01.json";
import { loadGameData } from "../../../src/data/loader";
import story from "../../../src/data/story/level-01.json";
import structures from "../../../src/data/structures.json";
import units from "../../../src/data/units.json";
import { createDefLookup } from "../../../src/sim/defs";
import { fromInt, toInt } from "../../../src/sim/fixed";
import { installMovement } from "../../../src/sim/movement";
import { isMovingOrder, Stepping } from "../../../src/sim/orderState";
import { Rng } from "../../../src/sim/rng";
import { Sim } from "../../../src/sim/tick";
import { defSpeedTable } from "../../../src/sim/unitSpeeds";
import { createWorld, spawnEntity, type Player } from "../../../src/sim/world";
import { NO_FLIERS } from "./noFliers";

const MAP = 16;
const ORDER_EVERY = 7;
const DEST_SPAN = 5;
const WALKER_DEF = 1;
const SECOND_DEF = 2;
const players: Player[] = [
  { id: 0, factionId: "a", supplies: 0, powerProduced: 0, powerUsed: 0, isAI: false },
  { id: 1, factionId: "b", supplies: 0, powerProduced: 0, powerUsed: 0, isAI: true },
];

export type Crowd = "infantry" | "mixed";

function speedsOf(): { infantry: number; buggy: number } {
  const tables = loadGameData({ factions, structures, units, levels: [levels], story });
  const lookup = createDefLookup(tables);
  const table = defSpeedTable(tables, lookup);
  return {
    infantry: table[lookup.unit("infantry")?.index ?? -1],
    buggy: table[lookup.unit("scout-buggy")?.index ?? -1],
  };
}

function crowdSim(seed: number, crowd: Crowd, rng: Rng): { sim: Sim; ids: number[] } {
  const { infantry, buggy } = speedsOf();
  const world = createWorld({ width: MAP, height: MAP, seed, players });
  const sim = new Sim(world);
  const second = crowd === "mixed" ? buggy : infantry;
  installMovement(sim, Int32Array.of(0, infantry, second), [], NO_FLIERS);
  const count = rng.int(50, 100);
  const ids: number[] = [];
  for (let slot = 0; slot < count; slot++) {
    const def = crowd === "mixed" && rng.next() < 0.3 ? SECOND_DEF : WALKER_DEF;
    ids.push(
      spawnEntity(world, {
        def,
        kind: 1,
        owner: slot % 2,
        x: fromInt(slot % MAP),
        y: fromInt(Math.floor(slot / MAP)),
        hp: 10,
      }),
    );
  }
  return { sim, ids };
}

function issueRandomOrders(sim: Sim, ids: readonly number[], rng: Rng): void {
  for (const seat of [0, 1]) {
    const mine = ids.filter((id) => sim.world.store.owner[id] === seat && rng.next() < 0.3);
    if (mine.length === 0) continue;
    const pick = rng.next();
    if (pick < 0.7) {
      const x = rng.int(0, DEST_SPAN);
      const y = rng.int(0, DEST_SPAN);
      sim.submit({ type: "move", unitIds: mine, x, y }, seat);
    } else {
      sim.submit({ type: pick < 0.85 ? "stop" : "holdPosition", unitIds: mine }, seat);
    }
  }
}

export function parkedTileShares(sim: Sim, ids: readonly number[]): number {
  const { store } = sim.world;
  const seen = new Set<number>();
  let shares = 0;
  for (const id of ids) {
    if (store.stepping[id] !== Stepping.Idle || isMovingOrder(store.order[id])) continue;
    const key = toInt(store.y[id]) * MAP + toInt(store.x[id]);
    if (seen.has(key)) shares++;
    seen.add(key);
  }
  return shares;
}

export function sharedParkedSamples(seed: number, crowd: Crowd, ticks: number): number {
  const rng = new Rng(seed);
  const { sim, ids } = crowdSim(seed, crowd, rng);
  let shares = 0;
  for (let tick = 0; tick < ticks; tick++) {
    if (tick % ORDER_EVERY === 0) issueRandomOrders(sim, ids, rng);
    sim.step();
    shares += parkedTileShares(sim, ids);
  }
  return shares;
}
