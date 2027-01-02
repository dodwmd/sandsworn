import { beginHarvests, type HarvestStart } from "./economy";
import type { EconomyTables } from "./economyTables";
import type { GroundView } from "./fliers";
import { toInt } from "./fixed";
import { POLL_TICKS } from "./harvestGiveUp";
import { HarvestState } from "./harvestState";
import { NOT_CARRIED } from "./lift/liftCargo";
import { Order } from "./orderState";
import type { Sim } from "./tick";
import type { World } from "./world";

function isComputerSeat(world: World, id: number): boolean {
  return world.players.some((player) => player.id === world.store.owner[id] && player.isAI);
}

function isResting(world: World, id: number): boolean {
  const { store } = world;
  return (
    isComputerSeat(world, id) &&
    store.state[id] === HarvestState.Idle &&
    store.order[id] === Order.Idle &&
    store.carriedBy[id] === NOT_CARRIED
  );
}

function restingStarts(world: World): HarvestStart[] {
  const { store } = world;
  return [...store.alive()]
    .filter((id) => isResting(world, id))
    .map((id) => ({ id, origin: { x: toInt(store.x[id]), y: toInt(store.y[id]) } }));
}

export function installAutoHarvest(sim: Sim, tables: EconomyTables, ground: GroundView): void {
  sim.systems.push((world) => {
    if (world.tick % POLL_TICKS !== 0) return;
    beginHarvests(world, tables, ground, restingStarts(world));
  });
}
