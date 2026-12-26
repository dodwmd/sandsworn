import type { Command } from "./commands";

const knownFields: Record<Command["type"], readonly string[]> = {
  move: ["unitIds", "x", "y"],
  attack: ["unitIds", "targetId"],
  attackMove: ["unitIds", "x", "y"],
  holdPosition: ["unitIds"],
  stop: ["unitIds"],
  harvest: ["unitIds", "x", "y"],
  queueStructure: ["player", "structureId"],
  placeStructure: ["player", "structureId", "x", "y"],
  placeSlab: ["player", "x", "y"],
  queueUnit: ["player", "producerId", "unitId"],
  cancelQueue: ["player", "itemId"],
  liftPickup: ["lifterId", "targetId"],
  liftDrop: ["lifterId", "x", "y"],
  setRally: ["producerId", "x", "y"],
  sell: ["structureId"],
};

export function isKnownType(type: unknown): type is Command["type"] {
  return typeof type === "string" && Object.hasOwn(knownFields, type);
}

export function sanitizeCommand(command: unknown): unknown {
  if (typeof command !== "object" || command === null) return command;
  const source = command as Record<string, unknown>;
  const { type } = source;
  if (!isKnownType(type)) return null;
  const picked: Record<string, unknown> = { type };
  for (const field of knownFields[type]) {
    if (source[field] !== undefined) picked[field] = source[field];
  }
  return structuredClone(picked);
}
