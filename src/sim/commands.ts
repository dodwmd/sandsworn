import type { World } from "./world";

export type Command =
  | { type: "move"; unitIds: number[]; x: number; y: number }
  | { type: "attack"; unitIds: number[]; targetId: number }
  | { type: "attackMove"; unitIds: number[]; x: number; y: number }
  | { type: "holdPosition"; unitIds: number[] }
  | { type: "stop"; unitIds: number[] }
  | { type: "harvest"; unitIds: number[]; x: number; y: number }
  | { type: "queueStructure"; player: number; structureId: number }
  | { type: "placeStructure"; player: number; structureId: number; x: number; y: number }
  | { type: "placeSlab"; player: number; x: number; y: number }
  | { type: "queueUnit"; player: number; producerId: number; unitId: number }
  | { type: "cancelQueue"; player: number; itemId: number }
  | { type: "liftPickup"; lifterId: number; targetId: number }
  | { type: "liftDrop"; lifterId: number; x: number; y: number }
  | { type: "setRally"; producerId: number; x: number; y: number }
  | { type: "sell"; structureId: number };

type RejectReason = "unknownUnit" | "wrongOwner" | "invalidTarget";

export interface QueuedCommand {
  player: number;
  command: Command;
}

export interface LoggedCommand extends QueuedCommand {
  tick: number;
}

type Check = RejectReason | null;

type Validators = {
  [K in Command["type"]]: (
    world: World,
    command: Extract<Command, { type: K }>,
    issuer: number,
  ) => Check;
};

function checkEntity(world: World, id: number, issuer: number): Check {
  if (!world.store.isAlive(id)) return "unknownUnit";
  return world.store.owner[id] === issuer ? null : "wrongOwner";
}

function checkEntities(world: World, ids: readonly number[], issuer: number): Check {
  for (const id of ids) {
    const problem = checkEntity(world, id, issuer);
    if (problem) return problem;
  }
  return null;
}

function checkPlayer(world: World, player: number, issuer: number): Check {
  const known = world.players.some((candidate) => candidate.id === player);
  return known && player === issuer ? null : "wrongOwner";
}

function checkEnemy(world: World, targetId: number, issuer: number): Check {
  const alive = world.store.isAlive(targetId);
  return alive && world.store.owner[targetId] !== issuer ? null : "invalidTarget";
}

function checkExists(world: World, id: number): Check {
  return world.store.isAlive(id) ? null : "unknownUnit";
}

const validators: Validators = {
  move: (w, c, p) => checkEntities(w, c.unitIds, p),
  attackMove: (w, c, p) => checkEntities(w, c.unitIds, p),
  holdPosition: (w, c, p) => checkEntities(w, c.unitIds, p),
  stop: (w, c, p) => checkEntities(w, c.unitIds, p),
  harvest: (w, c, p) => checkEntities(w, c.unitIds, p),
  attack: (w, c, p) => checkEntities(w, c.unitIds, p) ?? checkEnemy(w, c.targetId, p),
  queueStructure: (w, c, p) => checkPlayer(w, c.player, p),
  placeStructure: (w, c, p) => checkPlayer(w, c.player, p),
  placeSlab: (w, c, p) => checkPlayer(w, c.player, p),
  cancelQueue: (w, c, p) => checkPlayer(w, c.player, p),
  queueUnit: (w, c, p) => checkPlayer(w, c.player, p) ?? checkEntity(w, c.producerId, p),
  liftPickup: (w, c, p) => checkEntity(w, c.lifterId, p) ?? checkExists(w, c.targetId),
  liftDrop: (w, c, p) => checkEntity(w, c.lifterId, p),
  setRally: (w, c, p) => checkEntity(w, c.producerId, p),
  sell: (w, c, p) => checkEntity(w, c.structureId, p),
};

export function validateCommand(world: World, command: Command, issuer: number): Check {
  const validate = validators[command.type] as (w: World, c: Command, p: number) => Check;
  return validate(world, command, issuer);
}

export class CommandQueue {
  private pending: QueuedCommand[] = [];

  push(entry: QueuedCommand): void {
    this.pending.push(entry);
  }

  drain(): QueuedCommand[] {
    const drained = this.pending;
    this.pending = [];
    return drained;
  }
}
