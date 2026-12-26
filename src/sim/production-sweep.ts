import { STRUCTURE_QUEUE, type QueueItem } from "./production-state";
import { credit } from "./production-math";
import { playerOf } from "./production-context";
import type { World } from "./world";

function isCurrentProducer(world: World, id: number, gen: number): boolean {
  return world.store.isAlive(id) && world.store.gen[id] === gen;
}

function refund(world: World, item: QueueItem): void {
  const player = playerOf(world, item.player);
  if (player) credit(player, item.spent);
}

export function sweepOrphans(world: World): void {
  const { production } = world;
  const kept: QueueItem[] = [];
  for (const item of production.items) {
    const orphaned =
      item.producerId !== STRUCTURE_QUEUE &&
      !isCurrentProducer(world, item.producerId, item.producerGen);
    if (orphaned) refund(world, item);
    else kept.push(item);
  }
  production.items = kept;
  for (const [id, point] of production.rally) {
    if (!isCurrentProducer(world, id, point.gen)) production.rally.delete(id);
  }
}
