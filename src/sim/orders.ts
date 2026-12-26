import type { Command } from "./commands";
import type { World } from "./world";

export const Order = { Idle: 0, Move: 1, Attack: 2, AttackMove: 3, Hold: 4 } as const;

export function isMovingOrder(order: number): boolean {
  return order === Order.Move || order === Order.AttackMove;
}

const STEPPING = 1;
const STEPPING_THEN_REPLAN = 2;

function setOrder(world: World, id: number, order: number): void {
  const { store, paths } = world;
  store.order[id] = order;
  store.targetId[id] = -1;
  store.repaths[id] = 0;
  store.blockedTicks[id] = 0;
  if (store.stepping[id] === STEPPING) store.stepping[id] = STEPPING_THEN_REPLAN;
  else if (store.stepping[id] === 0) paths.clear(id);
}

function setAll(world: World, ids: readonly number[], order: number): void {
  for (const id of ids) setOrder(world, id, order);
}

function setDestination(world: World, ids: readonly number[], order: number, to: Tile): void {
  setAll(world, ids, order);
  for (const id of ids) {
    world.store.destX[id] = to.x;
    world.store.destY[id] = to.y;
  }
}

interface Tile {
  x: number;
  y: number;
}

export function applyOrder(world: World, command: Command): void {
  switch (command.type) {
    case "move":
      setDestination(world, command.unitIds, Order.Move, command);
      break;
    case "attackMove":
      setDestination(world, command.unitIds, Order.AttackMove, command);
      break;
    case "attack":
      setAll(world, command.unitIds, Order.Attack);
      for (const id of command.unitIds) world.store.targetId[id] = command.targetId;
      break;
    case "stop":
      setAll(world, command.unitIds, Order.Idle);
      break;
    case "holdPosition":
      setAll(world, command.unitIds, Order.Hold);
      break;
    default:
      break;
  }
}
