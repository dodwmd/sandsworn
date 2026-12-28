import type { FactionDef, StructureDef } from "../data/schema";
import { modifierOf, scaled } from "./production-math";
import type { ReliefPlan } from "./reliefPlan";
import type { Player, World } from "./world";

export interface ReliefRequest {
  readonly player: Player;
  readonly faction: FactionDef;
  readonly refinery: number;
}

interface OwnedStructure {
  readonly id: number;
  readonly def: StructureDef;
}

interface Seat {
  readonly player: Player;
  readonly faction: FactionDef;
  readonly units: readonly number[];
  readonly structures: readonly OwnedStructure[];
}

function seatOf(world: World, plan: ReliefPlan, player: Player, faction: FactionDef): Seat {
  const { store } = world;
  const owned = [...store.alive()].filter((id) => store.owner[id] === player.id);
  const structures = owned.flatMap((id) => {
    const def = plan.defs.structureAt(store.def[id]);
    return def ? [{ id, def }] : [];
  });
  const units = owned.filter((id) => store.def[id] === plan.harvester.index);
  return { player, faction, units, structures };
}

function hasHarvesterQueued(world: World, plan: ReliefPlan, player: Player): boolean {
  return world.production.items.some(
    (item) => item.player === player.id && item.index === plan.harvester.index,
  );
}

function canBuyHarvester(plan: ReliefPlan, seat: Seat): boolean {
  const cost = scaled(plan.harvester.def.cost, modifierOf(seat.faction, "unitCost"));
  const hasFactory = seat.structures.some(({ def }) =>
    def.produces.includes(plan.harvester.def.id),
  );
  return seat.player.supplies >= cost && hasFactory;
}

function requestOf(world: World, plan: ReliefPlan, player: Player): ReliefRequest | null {
  const faction = plan.defs.faction(player.factionId);
  if (!faction?.units.includes(plan.harvester.def.id)) return null;
  const seat = seatOf(world, plan, player, faction);
  const refinery = seat.structures.find(({ def }) => def.refine)?.id;
  if (refinery === undefined) return null;
  const covered =
    seat.units.length > 0 || hasHarvesterQueued(world, plan, player) || canBuyHarvester(plan, seat);
  return covered ? null : { player, faction, refinery };
}

export function reliefRequests(world: World, plan: ReliefPlan): ReliefRequest[] {
  return world.players.flatMap((player) => requestOf(world, plan, player) ?? []);
}
