import { fieldsOf, isKnownType } from "./command-schema";
import { ENTITY_CAPACITY } from "./world";

export const MAX_COMMAND_ARRAY_LENGTH = ENTITY_CAPACITY;

function readOwn(source: object, field: string): unknown {
  return Object.hasOwn(source, field) ? (source as Record<string, unknown>)[field] : undefined;
}

function copyByIndex(source: readonly unknown[]): unknown[] {
  if (source.length > MAX_COMMAND_ARRAY_LENGTH) throw new RangeError("command array too long");
  return Array.from({ length: source.length }, (_hole, index) => source[index]);
}

function plainCopy(value: unknown): unknown {
  return Array.isArray(value) ? copyByIndex(value as unknown[]) : value;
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
