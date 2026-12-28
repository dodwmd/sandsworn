import type { FactionDef } from "../data/schema";
import { boardPassenger, CourierLeg, hasLivePassenger, passengerOf } from "./courierDuty";
import { EntityKind, type UnitEntry } from "./defs";
import { fromInt, toInt } from "./fixed";
import { cargoOf } from "./liftCargo";
import { Order } from "./orderState";
import { resetOrder } from "./orders";
import type { Point } from "./pathfinding";
import { unitHp } from "./production-math";
import type { ReliefRequest } from "./reliefNeed";
import type { ReliefPlan } from "./reliefPlan";
import type { Grid } from "./terrain";
import { despawnEntity, spawnEntity, type World } from "./world";

function nearestEdge(grid: Grid, from: Point): Point {
  const edges = [
    { x: 0, y: from.y },
    { x: grid.width - 1, y: from.y },
    { x: from.x, y: 0 },
    { x: from.x, y: grid.height - 1 },
  ];
  const distance = (edge: Point): number => Math.abs(edge.x - from.x) + Math.abs(edge.y - from.y);
  return edges.reduce((best, edge) => (distance(edge) < distance(best) ? edge : best), edges[0]);
}

function tileOf(world: World, id: number): Point {
  return { x: toInt(world.store.x[id]), y: toInt(world.store.y[id]) };
}

interface Seat {
  readonly id: number;
  readonly faction: FactionDef;
}

function spawnUnitAt(world: World, seat: Seat, unit: UnitEntry, at: Point): number {
  return spawnEntity(world, {
    def: unit.index,
    kind: EntityKind.unit,
    owner: seat.id,
    x: fromInt(at.x),
    y: fromInt(at.y),
    hp: unitHp(unit.def, seat.faction),
  });
}

export function callInHarvester(world: World, plan: ReliefPlan, request: ReliefRequest): void {
  const faction = plan.defs.faction(request.player.factionId);
  if (!faction || !world.store.hasRoom(2)) return;
  const seat = { id: request.player.id, faction };
  const refinery = tileOf(world, request.refinery);
  const edge = nearestEdge(world.grid, refinery);
  const lifterId = spawnUnitAt(world, seat, plan.lifter, edge);
  const harvesterId = spawnUnitAt(world, seat, plan.harvester, edge);
  const { store } = world;
  boardPassenger(store, lifterId, harvesterId);
  resetOrder(world, lifterId, Order.Drop);
  store.destX[lifterId] = refinery.x;
  store.destY[lifterId] = refinery.y;
  store.timer[lifterId] = CourierLeg.Inbound;
}

function announceDelivery(world: World, courier: number): void {
  const { store } = world;
  if (!hasLivePassenger(store, courier)) return;
  const { id } = passengerOf(store, courier);
  world.events.push({ type: "harvesterDelivered", id, ...tileOf(world, id) });
}

function sendAway(world: World, courier: number): void {
  const exit = nearestEdge(world.grid, tileOf(world, courier));
  resetOrder(world, courier, Order.Move);
  world.store.destX[courier] = exit.x;
  world.store.destY[courier] = exit.y;
  world.store.timer[courier] = CourierLeg.Leaving;
}

function setDownHere(world: World, courier: number): void {
  const here = tileOf(world, courier);
  resetOrder(world, courier, Order.Drop);
  world.store.destX[courier] = here.x;
  world.store.destY[courier] = here.y;
}

function finishLeg(world: World, courier: number): void {
  if (cargoOf(world, courier).length > 0) setDownHere(world, courier);
  else despawnEntity(world, courier);
}

function advanceCourier(world: World, courier: number): void {
  const leg = world.store.timer[courier];
  if (leg === CourierLeg.Inbound && cargoOf(world, courier).length === 0) {
    announceDelivery(world, courier);
    sendAway(world, courier);
  } else if (leg === CourierLeg.Leaving && world.store.order[courier] === Order.Idle) {
    finishLeg(world, courier);
  }
}

export function advanceCouriers(world: World, plan: ReliefPlan): void {
  const { store } = world;
  for (const id of store.alive()) {
    if (store.def[id] === plan.lifter.index && store.timer[id] !== CourierLeg.None) {
      advanceCourier(world, id);
    }
  }
}
