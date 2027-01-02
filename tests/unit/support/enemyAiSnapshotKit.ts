import type { AiSnapshot } from "../../../src/ai/types";
import { buildAiSnapshot } from "../../../src/sim/enemyAiSnapshot";
import type { AiView } from "../../../src/sim/enemyAiView";
import { EntityKind } from "../../../src/sim/defs";
import type { Fog } from "../../../src/sim/fog";
import { fromInt } from "../../../src/sim/fixed";
import { STRUCTURE_QUEUE, type QueueItem } from "../../../src/sim/production-state";
import { spawnEntity, type World } from "../../../src/sim/world";
import { defs, ENEMY_SEAT } from "./enemyAiFixture";

export const PLAYER_YARD = 0;
export const ENEMY_YARD = 1;
export const NEUTRAL = -1;
export const QUEUE_LIMIT = 5;
export const SLAB_COST = 20;

export function viewOf(
  world: World,
  fog?: Fog,
  glintFields: AiView["glintFields"] = [],
  candidates: readonly string[] = [],
): AiView {
  return {
    world,
    defs,
    fog,
    glintFields,
    candidates,
    slabCost: SLAB_COST,
    queueLimit: QUEUE_LIMIT,
  };
}

export function unitIndex(id: string): number {
  return defs.unit(id)?.index ?? -1;
}

export function structureIndex(id: string): number {
  return defs.structure(id)?.index ?? -1;
}

export function spawn(
  world: World,
  defId: string,
  owner: number,
  at: { x: number; y: number },
): number {
  const structure = defs.structure(defId);
  const entry = structure ?? defs.unit(defId);
  return spawnEntity(world, {
    def: entry?.index ?? -1,
    kind: structure ? EntityKind.structure : EntityKind.unit,
    owner,
    x: fromInt(at.x),
    y: fromInt(at.y),
    hp: 10,
  });
}

export function addItem(world: World, patch: Partial<QueueItem>): number {
  const id = world.production.nextItemId++;
  world.production.items.push({
    id,
    player: ENEMY_SEAT,
    producerId: STRUCTURE_QUEUE,
    producerGen: 0,
    index: structureIndex("power"),
    cost: 150,
    total: 200000,
    hp: 800,
    buildSpeed: 1000,
    progress: 0,
    spent: 0,
    ready: false,
    ...patch,
  });
  return id;
}

export function snapshotOf(world: World, fog?: Fog, glint: AiView["glintFields"] = []): AiSnapshot {
  return buildAiSnapshot(viewOf(world, fog, glint), ENEMY_SEAT);
}

export function keepSlab(world: World, tiles: readonly { x: number; y: number }[]): void {
  world.grid.slabs.fill(0);
  for (const { x, y } of tiles) world.grid.setSlab(x, y, true);
}

export const YARD_TILES = [13, 14, 15].flatMap((x) => [7, 8, 9].map((y) => ({ x, y })));
export const SQUARE_AT_13_5 = [13, 14].flatMap((x) => [5, 6].map((y) => ({ x, y })));
export const ISLAND = [20, 21].flatMap((x) => [14, 15].map((y) => ({ x, y })));

export function withCandidates(world: World, candidates: readonly string[], fog?: Fog): AiSnapshot {
  return buildAiSnapshot(viewOf(world, fog, [], candidates), ENEMY_SEAT);
}
