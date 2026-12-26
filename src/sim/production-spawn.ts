import { EntityKind } from "./defs";
import { findNearestFree } from "./nearestFree";
import { occupiedTiles } from "./occupancy";
import type { ProductionContext } from "./production-context";
import type { Cell, QueueItem } from "./production-state";
import { spawnEntity, type SimEvent } from "./world";

function exitCell(ctx: ProductionContext, producerId: number): Cell {
  const { store, grid, production } = ctx.world;
  const rally = production.rally.get(producerId);
  if (rally) return rally;
  const height = ctx.defs.structureAt(store.def[producerId])?.footprint.h ?? 1;
  return { x: store.x[producerId], y: Math.min(grid.height - 1, store.y[producerId] + height) };
}

export function spawnUnit(ctx: ProductionContext, item: QueueItem): SimEvent | null {
  const { world } = ctx;
  const { grid } = world;
  const occupied = occupiedTiles(world, ctx.defs);
  const spot = findNearestFree(
    grid,
    exitCell(ctx, item.producerId),
    (x, y) => occupied.has(grid.idx(x, y)),
    Math.max(grid.width, grid.height),
  );
  if (!spot) return null;
  const id = spawnEntity(world, {
    def: item.index,
    kind: EntityKind.unit,
    owner: item.player,
    ...spot,
    hp: item.hp,
  });
  return { type: "buildComplete", id };
}
