import { fieldsOf, isKnownType, type Command, type FieldKind } from "./command-schema";
import type { RejectReason } from "./commands";
import type { World } from "./world";

type Check = RejectReason | null;
type FieldCheck = (world: World, value: unknown, issuer: number) => Check;
export type Verdict = { command: Command } | { reason: RejectReason };

function isIndex(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

export const MAX_DEF_ID_LENGTH = 64;
const DEF_ID_PATTERN = new RegExp(`^[a-z][a-z0-9-]{0,${String(MAX_DEF_ID_LENGTH - 1)}}$`);

function isDefId(value: unknown): value is string {
  return typeof value === "string" && DEF_ID_PATTERN.test(value);
}

function checkOwned(world: World, id: unknown, issuer: number): Check {
  if (!isIndex(id) || !world.store.isAlive(id)) return "unknownUnit";
  return world.store.owner[id] === issuer ? null : "wrongOwner";
}

function checkUnits(world: World, ids: unknown, issuer: number): Check {
  if (!Array.isArray(ids) || ids.length === 0) return "malformedCommand";
  for (const id of ids) {
    const problem = checkOwned(world, id, issuer);
    if (problem) return problem;
  }
  return null;
}

function checkEnemy(world: World, id: unknown, issuer: number): Check {
  const hostile = isIndex(id) && world.store.isAlive(id) && world.store.owner[id] !== issuer;
  return hostile ? null : "invalidTarget";
}

function checkPlayer(world: World, player: unknown, issuer: number): Check {
  const known = world.players.some((candidate) => candidate.id === player);
  return known && player === issuer ? null : "wrongOwner";
}

const fieldChecks: Record<FieldKind, FieldCheck> = {
  units: checkUnits,
  own: checkOwned,
  enemy: checkEnemy,
  id: (_world, value) => (isIndex(value) ? null : "malformedCommand"),
  defId: (_world, value) => (isDefId(value) ? null : "malformedCommand"),
  player: checkPlayer,
  x: (world, value) => (isIndex(value) && world.grid.inBounds(value, 0) ? null : "invalidTile"),
  y: (world, value) => (isIndex(value) && world.grid.inBounds(0, value) ? null : "invalidTile"),
};

function checkFields(world: World, command: Record<string, unknown>, issuer: number): Check {
  if (!isKnownType(command.type)) return "unknownCommand";
  for (const [field, kind] of fieldsOf(command.type)) {
    const problem = fieldChecks[kind](world, command[field], issuer);
    if (problem) return problem;
  }
  return command.type === "liftPickup" && command.targetId === command.lifterId
    ? "invalidTarget"
    : null;
}

export function validateCommand(world: World, raw: unknown, issuer: number): Verdict {
  const isRecord = typeof raw === "object" && raw !== null;
  const reason = isRecord
    ? checkFields(world, raw as Record<string, unknown>, issuer)
    : "unknownCommand";
  const verdict: Verdict = reason ? { reason } : { command: raw as Command };
  return verdict;
}
