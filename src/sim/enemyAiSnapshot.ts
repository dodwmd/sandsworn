import type { AiSnapshot, OwnedStructure, OwnedUnit, Point } from "../ai/types";
import { HIDDEN } from "../shared/fogState";
import { EntityKind } from "./defs";
import { placementFor, productionOf } from "./enemyAiProduction";
import type { AiView } from "./enemyAiView";
import { tileOf } from "./entityTile";
import { HarvestState } from "./harvestState";
import { NOT_CARRIED } from "./liftCargo";
import { Order } from "./orderState";
import { playerOf } from "./production-context";
import type { World } from "./world";

function structuresOf(
  { world, defs }: AiView,
  isWanted: (owner: number) => boolean,
): OwnedStructure[] {
  const { store } = world;
  return [...store.alive()].flatMap((id) => {
    const def = defs.structureAt(store.def[id]);
    const wanted = store.kind[id] === EntityKind.structure && isWanted(store.owner[id]);
    return wanted && def ? [{ id, defId: def.id, ...tileOf(world, id) }] : [];
  });
}

function activityOf(world: World, id: number): OwnedUnit["activity"] {
  const { store } = world;
  if (store.state[id] !== HarvestState.Idle) return "harvesting";
  return store.order[id] === Order.Idle ? "idle" : "busy";
}

function unitsOf({ world, defs }: AiView, player: number): OwnedUnit[] {
  const { store } = world;
  return [...store.alive()].flatMap((id) => {
    const def = defs.unitAt(store.def[id]);
    const own = store.kind[id] === EntityKind.unit && store.owner[id] === player;
    if (!own || !def || store.carriedBy[id] !== NOT_CARRIED) return [];
    return [{ id, defId: def.id, ...tileOf(world, id), activity: activityOf(world, id) }];
  });
}

function glintSitesOf({ fog, glintFields }: AiView, player: number): Point[] {
  return glintFields.filter((site) => fog?.stateAt(player, site.x, site.y) !== HIDDEN);
}

function enemyStructuresOf(view: AiView, player: number): AiSnapshot["visibleEnemyStructures"] {
  const { fog } = view;
  return structuresOf(view, (owner) => owner >= 0 && owner !== player).filter(
    (site) => fog?.isVisible(player, site.x, site.y) ?? true,
  );
}

function hostileUnitsOf({ world, defs, fog }: AiView, player: number): Point[] {
  const { store } = world;
  return [...store.alive()].flatMap((id) => {
    const owner = store.owner[id];
    const hostile = store.kind[id] === EntityKind.unit && owner >= 0 && owner !== player;
    if (!hostile || !defs.unitAt(store.def[id]) || store.carriedBy[id] !== NOT_CARRIED) return [];
    const at = tileOf(world, id);
    return (fog?.isVisible(player, at.x, at.y) ?? true) ? [at] : [];
  });
}

export function buildAiSnapshot(view: AiView, player: number): AiSnapshot {
  const { world, defs } = view;
  const structures = structuresOf(view, (owner) => owner === player);
  const production = productionOf(world, defs, player);
  const near = structures.at(0) ?? { x: 0, y: 0 };
  const placement = placementFor(view, player, near);
  const seat = playerOf(world, player);
  if (!seat) throw new RangeError(`unknown player ${String(player)}`);
  return {
    player,
    supplies: seat.supplies,
    structures,
    units: unitsOf(view, player),
    ...production,
    placementSites: placement.sites,
    unplaceableStructures: placement.unplaceable,
    glintSites: glintSitesOf(view, player),
    visibleEnemyStructures: enemyStructuresOf(view, player),
    visibleHostileUnits: hostileUnitsOf(view, player),
    engaged: world.battle.engaged[player] === 1,
  };
}
