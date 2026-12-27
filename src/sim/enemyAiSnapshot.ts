import type { AiSnapshot, OwnedStructure, OwnedUnit, Point } from "../ai/types";
import { HIDDEN } from "../shared/fogState";
import { EntityKind, type DefLookup } from "./defs";
import { placementSitesFor, productionOf } from "./enemyAiProduction";
import type { Fog } from "./fog";
import { toInt } from "./fixed";
import { Order } from "./orderState";
import { playerOf } from "./production-context";
import type { World } from "./world";

export interface AiView {
  readonly world: World;
  readonly defs: DefLookup;
  readonly fog: Fog | undefined;
  readonly glintFields: readonly Point[];
}

function tileOf(world: World, id: number): Point {
  return { x: toInt(world.store.x[id]), y: toInt(world.store.y[id]) };
}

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

function unitsOf({ world, defs }: AiView, player: number): OwnedUnit[] {
  const { store } = world;
  return [...store.alive()].flatMap((id) => {
    const def = defs.unitAt(store.def[id]);
    if (store.kind[id] !== EntityKind.unit || store.owner[id] !== player || !def) return [];
    const activity = store.order[id] === Order.Idle ? "idle" : "busy";
    return [{ id, defId: def.id, ...tileOf(world, id), activity }];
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

export function buildAiSnapshot(view: AiView, player: number): AiSnapshot {
  const { world, defs } = view;
  const structures = structuresOf(view, (owner) => owner === player);
  const production = productionOf(world, defs, player);
  const near = structures.at(0) ?? { x: 0, y: 0 };
  const seat = playerOf(world, player);
  if (!seat) throw new RangeError(`unknown player ${String(player)}`);
  return {
    player,
    supplies: seat.supplies,
    structures,
    units: unitsOf(view, player),
    ...production,
    placementSites: placementSitesFor(world, defs, production.readyStructures, near),
    glintSites: glintSitesOf(view, player),
    visibleEnemyStructures: enemyStructuresOf(view, player),
  };
}
