import { STRUCTURE_QUEUE, type QueueItem } from "./production-state";
import { credit } from "./production-math";
import { playerOf } from "./production-context";
import type { World } from "./world";

export function isCurrentProducer(world: World, id: number, gen: number): boolean {
  return world.store.isAlive(id) && world.store.gen[id] === gen;
}

export function isLiveItem(world: World, item: QueueItem): boolean {
  return (
    item.producerId === STRUCTURE_QUEUE ||
    isCurrentProducer(world, item.producerId, item.producerGen)
  );
}

function refund(world: World, item: QueueItem): void {
  const player = playerOf(world, item.player);
  if (player) credit(player, item.spent);
}

export function sweepOrphans(world: World): void {
  const { production } = world;
  const kept: QueueItem[] = [];
  for (const item of production.items) {
    if (isLiveItem(world, item)) kept.push(item);
    else refund(world, item);
  }
  production.items = kept;
  for (const [id, point] of production.rally) {
    if (!isCurrentProducer(world, id, point.gen)) production.rally.delete(id);
  }
}
