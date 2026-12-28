import { EntityKind } from "./defs";
import { modifierOf, scaled } from "./production-math";
import { STRUCTURE_QUEUE } from "./production-state";
import { isLiveItem } from "./production-sweep";
import type { ReliefPlan } from "./reliefPlan";
import type { Player, World } from "./world";

export interface ReliefRequest {
  readonly player: Player;
  readonly refinery: number;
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
    (item) =>
      item.player === player.id &&
      item.index === plan.harvester.index &&
      item.producerId !== STRUCTURE_QUEUE &&
      isLiveItem(world, item),
  );
}

function canBuyHarvester(
  world: World,
  plan: ReliefPlan,
  player: Player,
  owned: readonly number[],
): boolean {
  const faction = plan.defs.faction(player.factionId);
  if (!faction) return false;
  const cost = scaled(plan.harvester.def.cost, modifierOf(faction, "unitCost"));
  return player.supplies >= cost && owned.some((id) => isHarvesterFactory(world, plan, id));
}

function fieldsHarvester(plan: ReliefPlan, player: Player): boolean {
  return plan.defs.faction(player.factionId)?.units.includes(plan.harvester.def.id) ?? false;
}

function requestOf(world: World, plan: ReliefPlan, player: Player): ReliefRequest | null {
  const owned = ownedBy(world, player);
  const refinery = refineryOf(world, plan, owned);
  if (refinery === undefined || !fieldsHarvester(plan, player)) return null;
  const covered =
    hasHarvester(world, plan, owned) ||
    hasHarvesterQueued(world, plan, player) ||
    canBuyHarvester(world, plan, player, owned);
  return covered ? null : { player, refinery };
}

export function reliefRequests(world: World, plan: ReliefPlan): ReliefRequest[] {
  return world.players.flatMap((player) => requestOf(world, plan, player) ?? []);
}
