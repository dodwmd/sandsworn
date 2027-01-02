import type { UnitDef } from "../data/schema";
import type { Cell } from "../render/picking";

export type UnitClass = UnitDef["class"];

export interface SelectedUnit {
  readonly id: number;
  readonly owner: number;
  readonly armed: boolean;
  readonly lifts: boolean;
  readonly harvests: boolean;
  readonly cannotQueue?: boolean;
}

type EntityTarget = Cell & {
  readonly kind: "entity";
  readonly id: number;
  readonly owner: number;
  readonly unitClass: UnitClass | undefined;
  readonly refinery: boolean;
};

export type ClickTarget =
  (Cell & { readonly kind: "ground" }) | (Cell & { readonly kind: "glint" }) | EntityTarget;

export type UnitCommand =
  | {
      readonly type: "move" | "attackMove" | "harvest";
      readonly unitIds: number[];
      readonly x: number;
      readonly y: number;
      readonly queued?: true;
    }
  | {
      readonly type: "attack";
      readonly unitIds: number[];
      readonly targetId: number;
      readonly queued?: true;
    }
  | { readonly type: "stop" | "holdPosition" | "returnCargo"; readonly unitIds: number[] }
  | { readonly type: "liftPickup"; readonly lifterId: number; readonly targetId: number }
  | {
      readonly type: "liftDrop";
      readonly lifterId: number;
      readonly x: number;
      readonly y: number;
    };

export function selectedUnitFromDef(id: number, owner: number, def: UnitDef): SelectedUnit {
  return {
    id,
    owner,
    armed: def.weapon !== undefined,
    lifts: def.lift !== undefined,
    harvests: def.harvest !== undefined,
  };
}

export const MAX_SELECTION = 4096;

const CARRIABLE: readonly UnitClass[] = ["vehicle", "harvester"];

const isNonNegativeInteger = (n: number): boolean => Number.isInteger(n) && n >= 0;
const isCell = (cell: Cell): boolean => Number.isInteger(cell.x) && Number.isInteger(cell.y);
const byId = (a: SelectedUnit, b: SelectedUnit): number => a.id - b.id;

export function resolveSelection(
  ids: readonly number[],
  lookup: (id: number) => SelectedUnit | undefined,
): SelectedUnit[] {
  if (ids.length > MAX_SELECTION) return [];
  const units = new Map<number, SelectedUnit>();
  for (const id of ids) {
    const unit = isNonNegativeInteger(id) ? lookup(id) : undefined;
    if (unit?.id === id) units.set(id, unit);
  }
  return [...units.values()].sort(byId);
}

function ownUnits(selection: readonly SelectedUnit[], player: number): SelectedUnit[] {
  if (selection.length > MAX_SELECTION) return [];
  const unique = new Map<number, SelectedUnit>();
  for (const unit of selection) {
    if (unit.owner === player && isNonNegativeInteger(unit.id)) unique.set(unit.id, unit);
  }
  return [...unique.values()].sort(byId);
}

const ids = (units: readonly SelectedUnit[]): number[] => units.map((unit) => unit.id);

export const QUEUE_SKIPPED_NOTICE =
  "Harvesters and loaded lifters skipped: they cannot queue orders";

const refusesQueue = (unit: SelectedUnit): boolean => unit.harvests || unit.cannotQueue === true;

export function skippedFromQueue(
  selection: readonly SelectedUnit[],
  command: UnitCommand | undefined,
  player: number,
): boolean {
  if (command?.type === undefined || command.type === "attack") return false;
  if (!("queued" in command) || !("unitIds" in command)) return false;
  const named = new Set(command.unitIds);
  return ownUnits(selection, player).some((unit) => refusesQueue(unit) && !named.has(unit.id));
}

function queueable(units: readonly SelectedUnit[], queued: boolean): readonly SelectedUnit[] {
  const workers = units.filter((unit) => !refusesQueue(unit));
  return queued && workers.length > 0 ? workers : units;
}

const queuedFlag = (queued: boolean): { queued?: true } => (queued ? { queued: true } : {});

function cellCommand(
  type: "move" | "attackMove" | "harvest",
  units: readonly SelectedUnit[],
  cell: Cell,
  queued = false,
): UnitCommand | undefined {
  if (units.length === 0 || !isCell(cell)) return undefined;
  return {
    type,
    unitIds: ids(queueable(units, queued)),
    x: cell.x,
    y: cell.y,
    ...queuedFlag(queued),
  };
}

function attackOrder(
  selection: readonly SelectedUnit[],
  targetId: number,
  player: number,
  queued: boolean,
): UnitCommand | undefined {
  const armed = ownUnits(selection, player).filter((u) => u.armed);
  if (armed.length === 0 || !isNonNegativeInteger(targetId)) return undefined;
  const named = ids(queueable(armed, queued));
  return { type: "attack", unitIds: named, targetId, ...queuedFlag(queued) };
}

function harvestOrder(
  selection: readonly SelectedUnit[],
  cell: Cell,
  player: number,
): UnitCommand | undefined {
  const harvesters = ownUnits(selection, player).filter((u) => u.harvests);
  return cellCommand("harvest", harvesters, cell);
}

export function soleLifter(
  selection: readonly SelectedUnit[],
  player: number,
): SelectedUnit | undefined {
  const own = ownUnits(selection, player);
  const [only] = own;
  return own.length === 1 && only.lifts ? only : undefined;
}

function pickupOrder(
  selection: readonly SelectedUnit[],
  target: EntityTarget,
  player: number,
): UnitCommand | undefined {
  const lifter = soleLifter(selection, player);
  const carriable =
    target.unitClass !== undefined &&
    CARRIABLE.includes(target.unitClass) &&
    target.id !== lifter?.id;
  return lifter && carriable
    ? { type: "liftPickup", lifterId: lifter.id, targetId: target.id }
    : undefined;
}

function returnOrder(
  selection: readonly SelectedUnit[],
  target: EntityTarget,
  player: number,
): UnitCommand | undefined {
  if (!target.refinery) return undefined;
  const harvesters = ownUnits(selection, player).filter((u) => u.harvests);
  return harvesters.length === 0 ? undefined : { type: "returnCargo", unitIds: ids(harvesters) };
}

function entityOrder(
  selection: readonly SelectedUnit[],
  target: EntityTarget,
  player: number,
  queued: boolean,
): UnitCommand | undefined {
  const specific =
    target.owner === player
      ? (returnOrder(selection, target, player) ?? pickupOrder(selection, target, player))
      : attackOrder(selection, target.id, player, queued);
  return specific ?? cellCommand("move", ownUnits(selection, player), target, queued);
}

export function contextOrder(
  selection: readonly SelectedUnit[],
  target: ClickTarget,
  player: number,
  queued = false,
): UnitCommand | undefined {
  if (target.kind === "entity") return entityOrder(selection, target, player, queued);
  const harvest = target.kind === "glint" ? harvestOrder(selection, target, player) : undefined;
  return harvest ?? cellCommand("move", ownUnits(selection, player), target, queued);
}

export function attackMoveOrder(
  selection: readonly SelectedUnit[],
  cell: Cell,
  player: number,
  queued = false,
): UnitCommand | undefined {
  return cellCommand("attackMove", ownUnits(selection, player), cell, queued);
}

export function moveOrder(
  selection: readonly SelectedUnit[],
  cell: Cell,
  player: number,
): UnitCommand | undefined {
  return cellCommand("move", ownUnits(selection, player), cell);
}

export function liftDropOrder(
  selection: readonly SelectedUnit[],
  cell: Cell,
  player: number,
): UnitCommand | undefined {
  const lifter = soleLifter(selection, player);
  return lifter && isCell(cell)
    ? { type: "liftDrop", lifterId: lifter.id, x: cell.x, y: cell.y }
    : undefined;
}

function unitsOnly(
  type: "stop" | "holdPosition",
  selection: readonly SelectedUnit[],
  player: number,
): UnitCommand | undefined {
  const own = ownUnits(selection, player);
  return own.length === 0 ? undefined : { type, unitIds: ids(own) };
}

export function stopOrder(
  selection: readonly SelectedUnit[],
  player: number,
): UnitCommand | undefined {
  return unitsOnly("stop", selection, player);
}

export function holdOrder(
  selection: readonly SelectedUnit[],
  player: number,
): UnitCommand | undefined {
  return unitsOnly("holdPosition", selection, player);
}
