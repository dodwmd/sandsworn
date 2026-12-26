import type { Command } from "./commands";
import { assignDistinctGoals } from "./goals";
import { Order, Stepping } from "./orderState";
import type { World } from "./world";

function resetOrder(world: World, id: number, order: number): void {
  const { store, paths } = world;
  store.order[id] = order;
  store.targetId[id] = -1;
  store.repaths[id] = 0;
  store.blockedTicks[id] = 0;
  if (store.stepping[id] === Stepping.Moving) store.stepping[id] = Stepping.ThenReplan;
  else if (store.stepping[id] === Stepping.Idle) paths.clear(id);
}

function setDestination(world: World, id: number, x: number, y: number): void {
  world.store.destX[id] = x;
  world.store.destY[id] = y;
}

export function issueMove(world: World, id: number, x: number, y: number): void {
  resetOrder(world, id, Order.Move);
  setDestination(world, id, x, y);
}

export function issueStop(world: World, id: number): void {
  resetOrder(world, id, Order.Idle);
}

function moveGroup(
  world: World,
  unitIds: readonly number[],
  order: number,
  target: { x: number; y: number },
): void {
  const ids = [...new Set(unitIds)].sort((a, b) => a - b);
  for (const id of ids) {
    resetOrder(world, id, order);
    setDestination(world, id, target.x, target.y);
  }
  assignDistinctGoals(world, ids, target);
}

function setAll(world: World, ids: readonly number[], order: number): void {
  for (const id of ids) resetOrder(world, id, order);
}

export function applyOrder(world: World, command: Command): void {
  switch (command.type) {
    case "move":
      moveGroup(world, command.unitIds, Order.Move, command);
      break;
    case "attackMove":
      moveGroup(world, command.unitIds, Order.AttackMove, command);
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
