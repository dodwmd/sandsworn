import type { Command } from "./commands";
import { isSameEntity } from "./entityRef";
import type { GroundView } from "./fliers";
import { NOT_CARRIED } from "./lift/liftCargo";
import type { OrderLeg } from "./orderQueue";
import { Order } from "./orderState";
import { applyOrder } from "./orders";
import type { World } from "./world";

interface Start {
  readonly leg: OrderLeg;
  readonly ids: number[];
  readonly rests: Map<number, OrderLeg[]>;
}

function isReady(world: World, id: number): boolean {
  const { store } = world;
  return store.order[id] === Order.Idle && store.carriedBy[id] === NOT_CARRIED;
}

function isLive(world: World, id: number, leg: OrderLeg): boolean {
  if (leg.order !== Order.Attack) return true;
  const { store } = world;
  const target = { id: leg.targetId, gen: leg.targetGen };
  return (
    isSameEntity(store, target) &&
    store.carriedBy[leg.targetId] === NOT_CARRIED &&
    store.owner[leg.targetId] !== store.owner[id]
  );
}

function groupKey(id: number, leg: OrderLeg): string {
  if (leg.order === Order.Attack) return `attack:${String(id)}`;
  return `${String(leg.order)}:${String(leg.x)},${String(leg.y)}`;
}

function commandFor({ leg, ids }: Start): Command {
  if (leg.order === Order.Attack) return { type: "attack", unitIds: ids, targetId: leg.targetId };
  const type = leg.order === Order.Move ? "move" : "attackMove";
  return { type, unitIds: ids, x: leg.x, y: leg.y };
}

function collectStarts(world: World): Start[] {
  const starts = new Map<string, Start>();
  for (const id of world.orderQueue.idsAscending()) {
    if (!isReady(world, id)) continue;
    const legs = world.orderQueue.takeAll(id);
    const next = legs.findIndex((leg) => isLive(world, id, leg));
    if (next < 0) continue;
    const key = groupKey(id, legs[next]);
    const start = starts.get(key) ?? {
      leg: legs[next],
      ids: [],
      rests: new Map<number, OrderLeg[]>(),
    };
    start.ids.push(id);
    start.rests.set(id, legs.slice(next + 1));
    starts.set(key, start);
  }
  return [...starts.values()];
}

export function advanceQueues(world: World, ground: GroundView): void {
  for (const start of collectStarts(world)) {
    applyOrder(world, commandFor(start), ground);
    for (const [id, rest] of start.rests) world.orderQueue.restore(id, rest);
  }
}
