import { isSameEntity } from "./entityRef";
import { Order } from "./orderState";
import type { World } from "./world";

export interface QueuedLegView {
  readonly unit: number;
  readonly order: number;
  readonly x: number;
  readonly y: number;
  readonly target: number;
}

const NO_TARGET = -1;

export function queuedLegsOf(world: World, playerId: number): QueuedLegView[] {
  const { store, orderQueue } = world;
  const views: QueuedLegView[] = [];
  for (const unit of orderQueue.idsAscending()) {
    if (store.owner[unit] !== playerId) continue;

    for (const leg of orderQueue.legsOf(unit)) {
      const isAttack = leg.order === Order.Attack;
      if (isAttack && !isSameEntity(store, { id: leg.targetId, gen: leg.targetGen })) continue;
      views.push({
        unit,
        order: leg.order,
        x: leg.x,
        y: leg.y,
        target: isAttack ? leg.targetId : NO_TARGET,
      });
    }
  }
  return views;
}
