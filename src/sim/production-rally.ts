import type { RejectReason } from "./commands";
import { EntityKind } from "./defs";
import { NEAREST_FREE_RADIUS } from "./goals";
import { findNearestFree } from "./nearestFree";
import { issueMove } from "./orders";
import type { ProductionContext } from "./production-context";
import type { Cell } from "./production-state";
import { isCurrentProducer } from "./production-sweep";
import type { World } from "./world";

type Verdict = RejectReason | null;

function producesUnits(ctx: ProductionContext, producerId: number): boolean {
  const { store } = ctx.world;
  const def =
    store.kind[producerId] === EntityKind.structure
      ? ctx.defs.structureAt(store.def[producerId])
      : undefined;
  return def !== undefined && def.produces.length > 0;
}

export function setRally(
  ctx: ProductionContext,
  producerId: number,
  x: number,
  y: number,
): Verdict {
  if (!producesUnits(ctx, producerId)) return "notProducer";
  const { store, production } = ctx.world;
  production.rally.set(producerId, { x, y, gen: store.gen[producerId] });
  return null;
}

export function clearRally(ctx: ProductionContext, producerId: number): Verdict {
  if (!producesUnits(ctx, producerId)) return "notProducer";
  ctx.world.production.rally.delete(producerId);
  return null;
}

function rallyOf(world: World, producerId: number): Cell | undefined {
  const point = world.production.rally.get(producerId);
  return point && isCurrentProducer(world, producerId, point.gen) ? point : undefined;
}

export function sendToRally(
  ctx: ProductionContext,
  producerId: number,
  unitId: number,
  occupied: Set<number>,
): void {
  const rally = rallyOf(ctx.world, producerId);
  if (!rally) return;
  const { grid } = ctx.world;
  const goal = findNearestFree(
    grid,
    rally,
    (x, y) => occupied.has(grid.idx(x, y)),
    NEAREST_FREE_RADIUS,
  );
  if (!goal) return;
  occupied.add(grid.idx(goal.x, goal.y));
  issueMove(ctx.world, unitId, goal.x, goal.y);
}

export interface OwnedRally extends Cell {
  readonly producer: number;
}

export function ralliesOf(world: World, player: number): OwnedRally[] {
  return [...world.production.rally.keys()]
    .sort((a, b) => a - b)
    .filter((producer) => world.store.owner[producer] === player)
    .flatMap((producer) => {
      const point = rallyOf(world, producer);
      return point ? [{ producer, x: point.x, y: point.y }] : [];
    });
}
