import { fieldsOf, isKnownType } from "./command-schema";

export function sanitizeCommand(command: unknown): unknown {
  if (typeof command !== "object" || command === null) return command;
  const source = command as Record<string, unknown>;
  const { type } = source;
  if (!isKnownType(type)) return null;
  const picked: Record<string, unknown> = { type };
  for (const [field] of fieldsOf(type)) {
    if (source[field] !== undefined) picked[field] = source[field];
  }
  return structuredClone(picked);
}
