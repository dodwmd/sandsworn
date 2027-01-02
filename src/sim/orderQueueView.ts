import { isSameEntity } from "./entityRef";
import type { OrderLeg } from "./orderQueue";
import { Order } from "./orderState";
import type { World } from "./world";

export interface QueuedLegColumns {
  readonly unit: Int32Array;
  readonly x: Int32Array;
  readonly y: Int32Array;
  readonly target: Int32Array;
}

const NO_TARGET = -1;

function isShown(world: World, leg: OrderLeg, visible: ReadonlySet<number> | undefined): boolean {
  if (leg.order !== Order.Attack) return true;
  const sameEntity = isSameEntity(world.store, { id: leg.targetId, gen: leg.targetGen });
  return sameEntity && (visible === undefined || visible.has(leg.targetId));
}

export function queuedLegsOf(
  world: World,
  playerId: number,
  visible?: ReadonlySet<number>,
): QueuedLegColumns {
  const unit: number[] = [];
  const x: number[] = [];
  const y: number[] = [];
  const target: number[] = [];
  for (const id of world.orderQueue.idsAscending()) {
    if (world.store.owner[id] !== playerId) continue;
    for (const leg of world.orderQueue.legsOf(id)) {
      if (!isShown(world, leg, visible)) continue;
      unit.push(id);
      x.push(leg.x);
      y.push(leg.y);
      target.push(leg.order === Order.Attack ? leg.targetId : NO_TARGET);
    }
  }
  return {
    unit: Int32Array.from(unit),
    x: Int32Array.from(x),
    y: Int32Array.from(y),
    target: Int32Array.from(target),
  };
}
