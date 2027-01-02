import { bindTarget } from "./entityRef";
import type { Command } from "./commands";
import type { GroundView } from "./fliers";
import { assignDistinctGoals } from "./goals";
import { Order, Stepping } from "./orderState";
import type { World } from "./world";

export function resetOrder(world: World, id: number, order: number): void {
  world.orderQueue.clear(id);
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

function moveGroup(world: World, command: MoveCommand, order: number, ground: GroundView): void {
  const ids = [...new Set(command.unitIds)].sort((a, b) => a - b);
  for (const id of ids) {
    resetOrder(world, id, order);
    setDestination(world, id, command.x, command.y);
  }
  const walkers = ids.filter((id) => !ground.isFlier(world.store.def[id]));
  assignDistinctGoals(world, walkers, command, ground.footprints);
}

function setAll(world: World, ids: readonly number[], order: number): void {
  for (const id of ids) resetOrder(world, id, order);
}

export function applyOrder(world: World, command: Command, ground: GroundView): void {
  switch (command.type) {
    case "move":
      moveGroup(world, command, Order.Move, ground);
      break;
    case "attackMove":
      moveGroup(world, command, Order.AttackMove, ground);
      break;
    case "attack":
      setAll(world, command.unitIds, Order.Attack);
      for (const id of command.unitIds) bindTarget(world.store, id, command.targetId);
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
