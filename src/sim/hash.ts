import type { BattleState } from "./battle";
import type { EntityStore } from "./entities";
import { Fnv1a } from "./fnv1a";
import type { OrderQueues } from "./orderQueue";
import type { PathStore } from "./pathStore";
import type { ProductionState, QueueItem } from "./production-state";
import type { Grid } from "./terrain";
import type { Vibration } from "./wyrm/vibration";
import type { Player, SubmergedWyrm, World } from "./world";

type Column = ArrayLike<number>;

function mixColumn(hash: Fnv1a, column: Column, length: number): void {
  for (let i = 0; i < length; i++) hash.int(column[i]);
}

function mixGrid(hash: Fnv1a, grid: Grid): void {
  const cells = grid.width * grid.height;
  hash.int(grid.width);
  hash.int(grid.height);
  mixColumn(hash, grid.terrains, cells);
  mixColumn(hash, grid.glints, cells);
  mixColumn(hash, grid.slabs, cells);
}

function mixPlayer(hash: Fnv1a, player: Player): void {
  hash.int(player.id);
  hash.text(player.factionId);
  hash.int(player.supplies);
  hash.int(player.powerProduced);
  hash.int(player.powerUsed);
  hash.int(player.isAI ? 1 : 0);
}

function entityColumns(store: EntityStore): Column[] {
  return [
    store.aliveFlags,
    store.gen,
    store.def,
    store.kind,
    store.owner,
    store.x,
    store.y,
    store.hp,
    store.order,
    store.targetId,
    store.destX,
    store.destY,
    store.cooldown,
    store.cargo,
    store.state,
    store.timer,
    store.retries,
    store.loops,
    store.refineryGen,
    store.failedFirst,
    store.failedSecond,
    store.failedThird,
    store.stepping,
    store.blockedTicks,
    store.repaths,
    store.carriedBy,
    store.targetGen,
  ];
}

function mixStore(hash: Fnv1a, store: EntityStore): void {
  hash.int(store.highWater);
  for (const column of entityColumns(store)) mixColumn(hash, column, store.highWater);
}

function mixPaths(hash: Fnv1a, paths: PathStore, highWater: number): void {
  for (let id = 0; id < highWater; id++) hash.int(paths.cursorOf(id));
  const entries = paths.entriesByAscendingId();
  hash.int(entries.length);
  for (const [id, tiles] of entries) {
    hash.int(id);
    hash.int(tiles.length);
    mixColumn(hash, tiles, tiles.length);
    mixShoveState(hash, paths, id);
  }
}

function mixShoveState(hash: Fnv1a, paths: PathStore, id: number): void {
  const friendTiles = paths.friendTilesOf(id);
  if (friendTiles.length === 0) return;
  hash.int(friendTiles.length);
  for (const tile of friendTiles) hash.int(tile);
}

function mixQueueItem(hash: Fnv1a, item: QueueItem): void {
  const numbers = [
    item.id,
    item.player,
    item.producerId,
    item.producerGen,
    item.index,
    item.cost,
    item.total,
    item.hp,
    item.buildSpeed,
    item.progress,
    item.spent,
    item.ready ? 1 : 0,
  ];
  for (const value of numbers) hash.int(value);
}

function mixProduction(hash: Fnv1a, production: ProductionState): void {
  hash.int(production.nextItemId);
  hash.int(production.items.length);
  for (const item of production.items) mixQueueItem(hash, item);
  const rally = [...production.rally].sort(([a], [b]) => a - b);
  hash.int(rally.length);
  for (const [producerId, point] of rally) {
    for (const value of [producerId, point.x, point.y, point.gen]) hash.int(value);
  }
  mixRepairs(hash, production);
}

function mixRepairs(hash: Fnv1a, production: ProductionState): void {
  if (production.repair.size === 0) return;
  const repairs = [...production.repair].sort(([a], [b]) => a - b);
  hash.int(repairs.length);
  for (const [id, state] of repairs) {
    for (const value of [id, state.gen, state.credit, state.paused ? 1 : 0]) hash.int(value);
  }
}

function mixVibration(hash: Fnv1a, vibration: Vibration): void {
  mixColumn(hash, vibration.cells, vibration.cells.length);
}

function mixBattle(hash: Fnv1a, battle: BattleState): void {
  hash.int(battle.outcome);
  mixColumn(hash, battle.seen, battle.seen.length);
  mixColumn(hash, battle.engaged, battle.engaged.length);
}

function mixSubmerged(hash: Fnv1a, submerged: readonly SubmergedWyrm[]): void {
  for (const wyrm of submerged) {
    for (const value of [wyrm.def, wyrm.hp, wyrm.tileX, wyrm.tileY, wyrm.resurfaceTick]) {
      hash.int(value);
    }
  }
}

function mixOrderQueues(hash: Fnv1a, queues: OrderQueues): void {
  for (const id of queues.idsAscending()) {
    const legs = queues.legsOf(id);
    hash.int(id);
    hash.int(legs.length);
    for (const leg of legs) {
      for (const value of [leg.order, leg.x, leg.y, leg.targetId, leg.targetGen]) hash.int(value);
    }
  }
}

export function hashWorld(world: World): string {
  const hash = new Fnv1a();
  hash.int(world.tick);
  hash.int(world.rngState);
  hash.int(world.players.length);
  for (const player of world.players) mixPlayer(hash, player);
  mixGrid(hash, world.grid);
  mixStore(hash, world.store);
  mixPaths(hash, world.paths, world.store.highWater);
  mixProduction(hash, world.production);
  mixVibration(hash, world.vibration);
  mixBattle(hash, world.battle);
  mixSubmerged(hash, world.submerged);
  mixColumn(hash, world.disturbance.cells, world.disturbance.cells.length);
  mixOrderQueues(hash, world.orderQueue);
  return hash.digest();
}
