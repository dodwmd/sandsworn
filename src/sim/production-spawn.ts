import { EntityKind } from "./defs";
import { fromInt, toInt } from "./fixed";
import { entityFootprint } from "./footprints";
import { findNearestFree } from "./nearestFree";
import type { ProductionContext } from "./production-context";
import type { Cell, QueueItem } from "./production-state";
import { spawnEntity, type SimEvent } from "./world";

function exitCell(ctx: ProductionContext, producerId: number): Cell {
  const { store, grid, production } = ctx.world;
  const rally = production.rally.get(producerId);
  if (rally) return rally;
  const { h: height } = entityFootprint(ctx.defs, store, producerId);
  const below = toInt(store.y[producerId]) + height;
  return { x: toInt(store.x[producerId]), y: Math.min(grid.height - 1, below) };
}

export function spawnUnit(
  ctx: ProductionContext,
  item: QueueItem,
  occupied: Set<number>,
): SimEvent | null {
  const { world } = ctx;
  const { grid } = world;
  if (!world.store.hasRoom()) return null;
  const spot = findNearestFree(
    grid,
    exitCell(ctx, item.producerId),
    (x, y) => occupied.has(grid.idx(x, y)),
    Math.max(grid.width, grid.height),
  );
  if (!spot) return null;
  occupied.add(grid.idx(spot.x, spot.y));
  const id = spawnEntity(world, {
    def: item.index,
    kind: EntityKind.unit,
    owner: item.player,
    x: fromInt(spot.x),
    y: fromInt(spot.y),
    hp: item.hp,
  });
  return { type: "buildComplete", id };
}
