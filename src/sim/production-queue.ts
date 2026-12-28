import type { FactionDef, StructureDef } from "../data/schema";
import type { RejectReason } from "./commands";
import { EntityKind } from "./defs";
import type { ProductionContext } from "./production-context";
import { credit, modifierOf, scaled, totalProgress } from "./production-math";
import { isLiveItem } from "./production-sweep";
import { STRUCTURE_QUEUE, type QueueItem } from "./production-state";
import type { Player, World } from "./world";

type Verdict = RejectReason | null;

function ownedStructureIds(ctx: ProductionContext, player: number): Set<string> {
  const { store } = ctx.world;
  const owned = new Set<string>();
  for (const id of store.alive()) {
    if (store.owner[id] !== player || store.kind[id] !== EntityKind.structure) continue;
    const def = ctx.defs.structureAt(store.def[id]);
    if (def) owned.add(def.id);
  }
  return owned;
}

function structureAllowed(faction: FactionDef, def: StructureDef): boolean {
  if (!faction.structures.includes(def.id)) return false;
  return def.factionOnly === undefined || def.factionOnly === faction.id;
}

function belongsToQueue(
  ctx: ProductionContext,
  item: QueueItem,
  producerId: number,
  player: number,
): boolean {
  if (!isLiveItem(ctx.world, item)) return false;
  if (producerId === STRUCTURE_QUEUE) {
    return item.producerId === STRUCTURE_QUEUE && item.player === player;
  }
  return item.producerId === producerId;
}

function queueLength(ctx: ProductionContext, producerId: number, player: number): number {
  return ctx.world.production.items.filter((item) => belongsToQueue(ctx, item, producerId, player))
    .length;
}

function enqueue(ctx: ProductionContext, item: Omit<QueueItem, "id">): void {
  const { production } = ctx.world;
  production.items.push({ ...item, id: production.nextItemId++ });
}

export function committedSupplies(world: World, player: number): number {
  let owed = 0;
  for (const item of world.production.items) {
    if (item.player === player && isLiveItem(world, item)) owed += item.cost - item.spent;
  }
  return owed;
}

function admission(
  ctx: ProductionContext,
  player: Player,
  producerId: number,
  cost: number,
): Verdict {
  if (queueLength(ctx, producerId, player.id) >= ctx.rules.queueLimit) return "queueFull";
  const available = player.supplies - committedSupplies(ctx.world, player.id);
  return available < cost ? "notEnoughSupplies" : null;
}

export function queueStructure(
  ctx: ProductionContext,
  player: Player,
  structureId: string,
): Verdict {
  const entry = ctx.defs.structure(structureId);
  if (!entry) return "unknownDefinition";
  const faction = ctx.defs.faction(player.factionId);
  if (!faction || !structureAllowed(faction, entry.def)) return "notAllowed";
  const owned = ownedStructureIds(ctx, player.id);
  if (!entry.def.requires.every((required) => owned.has(required))) return "requirementsUnmet";
  const refused = admission(ctx, player, STRUCTURE_QUEUE, entry.def.cost);
  if (refused) return refused;
  enqueue(ctx, {
    player: player.id,
    producerId: STRUCTURE_QUEUE,
    producerGen: 0,
    index: entry.index,
    cost: entry.def.cost,
    total: totalProgress(entry.def.buildTime),
    hp: entry.def.hp,
    buildSpeed: modifierOf(faction, "buildSpeed"),
    progress: 0,
    spent: 0,
    ready: false,
  });
  return null;
}

function canProduce(ctx: ProductionContext, producerId: number, unitId: string): boolean {
  const { store } = ctx.world;
  if (store.kind[producerId] !== EntityKind.structure) return false;
  const producer = ctx.defs.structureAt(store.def[producerId]);
  const unit = ctx.defs.unit(unitId);
  return (
    !!producer &&
    !!unit &&
    producer.produces.includes(unitId) &&
    unit.def.producedBy.includes(producer.id)
  );
}

export function queueUnit(
  ctx: ProductionContext,
  player: Player,
  producerId: number,
  unitId: string,
): Verdict {
  const entry = ctx.defs.unit(unitId);
  if (!entry) return "unknownDefinition";
  if (!canProduce(ctx, producerId, unitId)) return "notProducer";
  const faction = ctx.defs.faction(player.factionId);
  if (!faction?.units.includes(unitId)) return "notAllowed";
  const cost = scaled(entry.def.cost, modifierOf(faction, "unitCost"));
  const refused = admission(ctx, player, producerId, cost);
  if (refused) return refused;
  enqueue(ctx, {
    player: player.id,
    producerId,
    producerGen: ctx.world.store.gen[producerId],
    index: entry.index,
    cost,
    total: totalProgress(entry.def.buildTime),
    hp: Math.max(1, scaled(entry.def.hp, modifierOf(faction, "unitHealth"))),
    buildSpeed: modifierOf(faction, "buildSpeed"),
    progress: 0,
    spent: 0,
    ready: false,
  });
  return null;
}

export function cancelQueue(ctx: ProductionContext, player: Player, itemId: number): Verdict {
  const { items } = ctx.world.production;
  const position = items.findIndex(
    (item) => item.id === itemId && item.player === player.id && isLiveItem(ctx.world, item),
  );
  if (position < 0) return "unknownItem";
  credit(player, items[position].spent);
  items.splice(position, 1);
  return null;
}

export function setRally(
  ctx: ProductionContext,
  producerId: number,
  x: number,
  y: number,
): Verdict {
  const { store, production } = ctx.world;
  const def =
    store.kind[producerId] === EntityKind.structure
      ? ctx.defs.structureAt(store.def[producerId])
      : undefined;
  if (!def || def.produces.length === 0) return "notProducer";
  production.rally.set(producerId, { x, y, gen: store.gen[producerId] });
  return null;
}
