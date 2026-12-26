import type { ClientMessage, GameCommand, InitMessage } from "../game/protocol";
import { readArrayLike } from "../sim/read-array";

export const MAX_COMMANDS_PER_MESSAGE = 256;
export const MAX_FACTIONS = 8;
const MAX_ID_LENGTH = 64;

export type ParseResult =
  | { readonly ok: true; readonly message: ClientMessage }
  | { readonly ok: false; readonly error: string };

const reject = (error: string): ParseResult => ({ ok: false, error });

function ownField(source: object, field: string): unknown {
  return Object.hasOwn(source, field) ? (source as Record<string, unknown>)[field] : undefined;
}

function isId(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= MAX_ID_LENGTH;
}

function parseInit(source: object): ParseResult {
  const level = ownField(source, "level");
  const seed = ownField(source, "seed");
  const raw = ownField(source, "factions");
  if (!isId(level)) return reject("init.level must be a short non-empty string");
  if (typeof seed !== "number" || !Number.isSafeInteger(seed)) {
    return reject("init.seed must be an integer");
  }
  if (!Array.isArray(raw)) return reject("init.factions must be an array");
  const factions = readArrayLike(raw as unknown[], MAX_FACTIONS);
  if (factions.length === 0 || !factions.every(isId)) {
    return reject("init.factions must hold 1 to 8 short non-empty strings");
  }
  const message: InitMessage = { type: "init", level, factions, seed };
  return { ok: true, message };
}

function isCommand(value: unknown): value is GameCommand {
  return typeof value === "object" && value !== null && typeof ownField(value, "type") === "string";
}

function parseCommands(source: object): ParseResult {
  const raw = ownField(source, "cmds");
  if (!Array.isArray(raw)) return reject("commands.cmds must be an array");
  const cmds = readArrayLike(raw as unknown[], MAX_COMMANDS_PER_MESSAGE);
  if (!cmds.every(isCommand)) return reject("commands.cmds entries must be objects with a type");
  return { ok: true, message: { type: "commands", cmds } };
}

function parseTyped(source: object): ParseResult {
  const type = ownField(source, "type");
  if (type === "init") return parseInit(source);
  if (type === "commands") return parseCommands(source);
  return reject("unknown message type");
}

export function parseClientMessage(data: unknown): ParseResult {
  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    return reject("message must be an object");
  }
  try {
    return parseTyped(data);
  } catch (error) {
    return reject(error instanceof Error ? error.message : "unreadable message");
  }
}
