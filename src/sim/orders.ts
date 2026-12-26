import type { Command } from "./commands";
import type { Footprint } from "./footprints";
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

type MoveCommand = Extract<Command, { type: "move" | "attackMove" }>;

function moveGroup(
  world: World,
  command: MoveCommand,
  order: number,
  footprints: readonly Footprint[],
): void {
  const ids = [...new Set(command.unitIds)].sort((a, b) => a - b);
  for (const id of ids) {
    resetOrder(world, id, order);
    setDestination(world, id, command.x, command.y);
  }
  assignDistinctGoals(world, ids, command, footprints);
}

function setAll(world: World, ids: readonly number[], order: number): void {
  for (const id of ids) resetOrder(world, id, order);
}

export function applyOrder(world: World, command: Command, footprints: readonly Footprint[]): void {
  switch (command.type) {
    case "move":
      moveGroup(world, command, Order.Move, footprints);
      break;
    case "attackMove":
      moveGroup(world, command, Order.AttackMove, footprints);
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
