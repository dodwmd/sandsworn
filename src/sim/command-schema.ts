interface FieldValues {
  units: number[];
  own: number;
  enemy: number;
  id: number;
  defId: string;
  player: number;
  x: number;
  y: number;
  flag: boolean | undefined;
}

export type FieldKind = keyof FieldValues;

const commandSchemas = {
  move: { unitIds: "units", x: "x", y: "y", queued: "flag" },
  attack: { unitIds: "units", targetId: "enemy", queued: "flag" },
  attackMove: { unitIds: "units", x: "x", y: "y", queued: "flag" },
  holdPosition: { unitIds: "units" },
  stop: { unitIds: "units" },
  harvest: { unitIds: "units", x: "x", y: "y" },
  returnCargo: { unitIds: "units" },
  queueStructure: { player: "player", structureId: "defId" },
  placeStructure: { player: "player", structureId: "defId", x: "x", y: "y" },
  placeSlab: { player: "player", x: "x", y: "y" },
  queueUnit: { player: "player", producerId: "own", unitId: "defId" },
  cancelQueue: { player: "player", itemId: "id" },
  liftPickup: { lifterId: "own", targetId: "own" },
  liftDrop: { lifterId: "own", x: "x", y: "y" },
  setRally: { producerId: "own", x: "x", y: "y" },
  clearRally: { producerId: "own" },
  sell: { structureId: "own" },
  repair: { structureId: "own" },
} as const satisfies Record<string, Record<string, FieldKind>>;

type Schemas = typeof commandSchemas;

type Fields<T extends keyof Schemas, Optional extends boolean> = {
  -readonly [
    F in keyof Schemas[T] as (Schemas[T][F] extends "flag" ? true : false) extends Optional
      ? F
      : never
  ]: Schemas[T][F] extends "flag"
    ? boolean
    : Schemas[T][F] extends FieldKind
      ? FieldValues[Schemas[T][F]]
      : never;
};

export type Command = {
  [T in keyof Schemas]: { type: T } & Fields<T, false> & Partial<Fields<T, true>>;
}[keyof Schemas];

export type CommandType = Command["type"];

export function isKnownType(type: unknown): type is CommandType {
  return typeof type === "string" && Object.hasOwn(commandSchemas, type);
}

export function fieldsOf(type: CommandType): [string, FieldKind][] {
  return Object.entries<FieldKind>(commandSchemas[type]);
}
