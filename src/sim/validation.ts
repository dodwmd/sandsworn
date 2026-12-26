import type { Command, RejectReason } from "./commands";
import { isKnownType } from "./sanitize";
import type { World } from "./world";

type Check = RejectReason | null;

type Validators = {
  [K in Command["type"]]: (
    world: World,
    command: Extract<Command, { type: K }>,
    issuer: number,
  ) => Check;
};

function checkEntity(world: World, id: unknown, issuer: number): Check {
  if (typeof id !== "number" || !Number.isInteger(id) || !world.store.isAlive(id))
    return "unknownUnit";
  return world.store.owner[id] === issuer ? null : "wrongOwner";
}

function checkEntities(world: World, ids: unknown, issuer: number): Check {
  if (!Array.isArray(ids) || ids.length === 0) return "malformedCommand";
  for (const id of ids) {
    const problem = checkEntity(world, id, issuer);
    if (problem) return problem;
  }
  return null;
}

function checkTile(world: World, x: number, y: number): Check {
  const valid = Number.isInteger(x) && Number.isInteger(y) && world.grid.inBounds(x, y);
  return valid ? null : "invalidTile";
}

function checkPlayer(world: World, player: number, issuer: number): Check {
  const known = world.players.some((candidate) => candidate.id === player);
  return known && player === issuer ? null : "wrongOwner";
}

function checkEnemy(world: World, targetId: number, issuer: number): Check {
  const alive = Number.isInteger(targetId) && world.store.isAlive(targetId);
  return alive && world.store.owner[targetId] !== issuer ? null : "invalidTarget";
}

function checkPickupTarget(
  world: World,
  command: Extract<Command, { type: "liftPickup" }>,
  issuer: number,
): Check {
  if (command.targetId === command.lifterId) return "invalidTarget";
  return checkEntity(world, command.targetId, issuer);
}

const validators: Validators = {
  move: (w, c, p) => checkEntities(w, c.unitIds, p) ?? checkTile(w, c.x, c.y),
  attackMove: (w, c, p) => checkEntities(w, c.unitIds, p) ?? checkTile(w, c.x, c.y),
  holdPosition: (w, c, p) => checkEntities(w, c.unitIds, p),
  stop: (w, c, p) => checkEntities(w, c.unitIds, p),
  harvest: (w, c, p) => checkEntities(w, c.unitIds, p) ?? checkTile(w, c.x, c.y),
  attack: (w, c, p) => checkEntities(w, c.unitIds, p) ?? checkEnemy(w, c.targetId, p),
  queueStructure: (w, c, p) => checkPlayer(w, c.player, p),
  placeStructure: (w, c, p) => checkPlayer(w, c.player, p) ?? checkTile(w, c.x, c.y),
  placeSlab: (w, c, p) => checkPlayer(w, c.player, p) ?? checkTile(w, c.x, c.y),
  cancelQueue: (w, c, p) => checkPlayer(w, c.player, p),
  queueUnit: (w, c, p) => checkPlayer(w, c.player, p) ?? checkEntity(w, c.producerId, p),
  liftPickup: (w, c, p) => checkEntity(w, c.lifterId, p) ?? checkPickupTarget(w, c, p),
  liftDrop: (w, c, p) => checkEntity(w, c.lifterId, p) ?? checkTile(w, c.x, c.y),
  setRally: (w, c, p) => checkEntity(w, c.producerId, p) ?? checkTile(w, c.x, c.y),
  sell: (w, c, p) => checkEntity(w, c.structureId, p),
};

function hasKnownType(command: unknown): command is Command {
  if (typeof command !== "object" || command === null) return false;
  return isKnownType((command as { type?: unknown }).type);
}

export function validateCommand(world: World, command: unknown, issuer: number): Check {
  if (!hasKnownType(command)) return "unknownCommand";
  const validate = validators[command.type] as (w: World, c: Command, p: number) => Check;
  return validate(world, command, issuer);
}
