import { EntityKind } from "./defs";
import { startHarvest } from "./economy";
import { harvesterSpecAt, type EconomyTables } from "./economyTables";
import type { GroundView } from "./fliers";
import { toInt } from "./fixed";
import { POLL_TICKS } from "./harvestGiveUp";
import { HarvestState } from "./harvestState";
import { NOT_CARRIED } from "./liftCargo";
import { Order } from "./orderState";
import type { Sim } from "./tick";
import type { World } from "./world";

function isHumanSeat(world: World, owner: number): boolean {
  return world.players.some((player) => player.id === owner && !player.isAI);
}

function isIdleHarvester(world: World, tables: EconomyTables, id: number): boolean {
  const { store } = world;
  return (
    store.kind[id] === EntityKind.unit &&
    store.state[id] === HarvestState.Idle &&
    store.order[id] === Order.Idle &&
    store.carriedBy[id] === NOT_CARRIED &&
    isHumanSeat(world, store.owner[id]) &&
    harvesterSpecAt(tables, store.def[id]) !== null
  );
}

export function installAutoHarvest(sim: Sim, tables: EconomyTables, ground: GroundView): void {
  sim.systems.push((world) => {
    if (world.tick % POLL_TICKS !== 0) return;
    const { store } = world;
    for (const id of store.alive()) {
      if (!isIdleHarvester(world, tables, id)) continue;
      const at = { x: toInt(store.x[id]), y: toInt(store.y[id]) };
      startHarvest(world, tables, ground, { type: "harvest", unitIds: [id], ...at });
    }
  });
}
