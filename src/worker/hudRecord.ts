import type { HudQueueEntry, HudRecord } from "../game/protocol";
import { STRUCTURE_QUEUE, type QueueItem } from "../sim/production-state";
import { committedSupplies } from "../sim/production-queue";
import { queuedLegsOf } from "../sim/orderQueueView";
import { ralliesOf } from "../sim/production-rally";
import { repairsOf } from "../sim/production-repair";
import { isLiveItem } from "../sim/production-sweep";
import type { World } from "../sim/world";

function progressOf(item: QueueItem): number {
  return item.total === 0 ? 1 : item.progress / item.total;
}

function entryOf(item: QueueItem): HudQueueEntry {
  return {
    id: item.id,
    producer: item.producerId,
    kind: item.producerId === STRUCTURE_QUEUE ? "structure" : "unit",
    def: item.index,
    progress: progressOf(item),
    ready: item.ready,
  };
}

export function buildHud(world: World, playerId: number, visible?: ReadonlySet<number>): HudRecord {
  const player = world.players.find((candidate) => candidate.id === playerId);
  const queue = world.production.items
    .filter((item) => item.player === playerId && isLiveItem(world, item))
    .map(entryOf);
  return {
    supplies: player?.supplies ?? 0,
    committed: committedSupplies(world, playerId),
    powerProduced: player?.powerProduced ?? 0,
    powerUsed: player?.powerUsed ?? 0,
    queue,
    rallies: ralliesOf(world, playerId),
    repairs: repairsOf(world, playerId),
    queuedLegs: queuedLegsOf(world, playerId, visible),
  };
}
