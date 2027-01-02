import { fieldsOf, isKnownType } from "./command-schema";
import { readArrayLike } from "./read-array";
import { ENTITY_CAPACITY } from "./world";

export const MAX_COMMAND_ARRAY_LENGTH = ENTITY_CAPACITY;

function readOwn(source: object, field: string): unknown {
  return Object.hasOwn(source, field) ? (source as Record<string, unknown>)[field] : undefined;
}

function plainCopy(value: unknown): unknown {
  return Array.isArray(value) ? readArrayLike(value as unknown[], MAX_COMMAND_ARRAY_LENGTH) : value;
}

export function sanitizeCommand(command: unknown): unknown {
  if (typeof command !== "object" || command === null) return command;
  const type = readOwn(command, "type");
  if (!isKnownType(type)) return null;
  const picked: Record<string, unknown> = { type };
  for (const [field] of fieldsOf(type)) {
    const value = readOwn(command, field);
    if (value !== undefined) picked[field] = plainCopy(value);
  }
  return structuredClone(picked);
}
