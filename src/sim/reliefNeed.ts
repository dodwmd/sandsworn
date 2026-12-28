import type { FactionDef } from "../data/schema";
import { EntityKind } from "./defs";
import { modifierOf, scaled } from "./production-math";
import type { ReliefPlan } from "./reliefPlan";
import type { Player, World } from "./world";

export interface ReliefRequest {
  readonly player: Player;
  readonly faction: FactionDef;
  readonly refinery: number;
}

interface Seat {
  readonly player: Player;
  readonly faction: FactionDef;
  readonly owned: readonly number[];
}

function ownedBy(world: World, player: Player): number[] {
  const { store } = world;
  return [...store.alive()].filter((id) => store.owner[id] === player.id);
}

function isStructure(world: World, id: number): boolean {
  return world.store.kind[id] === EntityKind.structure;
}

function refineryOf(world: World, plan: ReliefPlan, owned: readonly number[]): number | undefined {
  return owned.find(
    (id) => isStructure(world, id) && plan.defs.structureAt(world.store.def[id])?.refine,
  );
}

function isHarvesterFactory(world: World, plan: ReliefPlan, id: number): boolean {
  if (!isStructure(world, id)) return false;
  const producer = plan.defs.structureAt(world.store.def[id]);
  return producer?.produces.includes(plan.harvester.def.id) ?? false;
}

function hasHarvester(world: World, plan: ReliefPlan, owned: readonly number[]): boolean {
  return owned.some((id) => world.store.def[id] === plan.harvester.index);
}

function hasHarvesterQueued(world: World, plan: ReliefPlan, player: Player): boolean {
  return world.production.items.some(
    (item) => item.player === player.id && item.index === plan.harvester.index,
  );
}

function canBuyHarvester(world: World, plan: ReliefPlan, seat: Seat): boolean {
  const cost = scaled(plan.harvester.def.cost, modifierOf(seat.faction, "unitCost"));
  return (
    seat.player.supplies >= cost && seat.owned.some((id) => isHarvesterFactory(world, plan, id))
  );
}

function requestOf(world: World, plan: ReliefPlan, player: Player): ReliefRequest | null {
  const faction = plan.defs.faction(player.factionId);
  if (!faction?.units.includes(plan.harvester.def.id)) return null;
  const seat = { player, faction, owned: ownedBy(world, player) };
  const refinery = refineryOf(world, plan, seat.owned);
  if (refinery === undefined) return null;
  const covered =
    hasHarvester(world, plan, seat.owned) ||
    hasHarvesterQueued(world, plan, player) ||
    canBuyHarvester(world, plan, seat);
  return covered ? null : { player, faction, refinery };
}

export function reliefRequests(world: World, plan: ReliefPlan): ReliefRequest[] {
  return world.players.flatMap((player) => requestOf(world, plan, player) ?? []);
}
