import type { UnitDef } from "../data/schema";
import type { GameCommand } from "../game/protocol";

export type UnitClass = UnitDef["class"];

export interface SelectedUnit {
  readonly id: number;
  readonly owner: number;
  readonly unitClass: UnitClass;
}

export interface Cell {
  readonly x: number;
  readonly y: number;
}

export type ClickTarget =
  | { readonly kind: "ground"; readonly x: number; readonly y: number }
  | { readonly kind: "glint"; readonly x: number; readonly y: number }
  | {
      readonly kind: "entity";
      readonly id: number;
      readonly owner: number;
      readonly unitClass: UnitClass | undefined;
    };

export const MAX_SELECTION = 4096;

const UNARMED: readonly UnitClass[] = ["harvester", "air"];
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

function unitsCommand(
  type: string,
  units: readonly SelectedUnit[],
  extra: Record<string, number>,
): GameCommand | undefined {
  return units.length === 0 ? undefined : { type, unitIds: ids(units), ...extra };
}

function cellCommand(
  type: string,
  selection: readonly SelectedUnit[],
  cell: Cell,
  player: number,
): GameCommand | undefined {
  if (!isCell(cell)) return undefined;
  return unitsCommand(type, ownUnits(selection, player), { x: cell.x, y: cell.y });
}

function attackOrder(
  selection: readonly SelectedUnit[],
  targetId: number,
  player: number,
): GameCommand | undefined {
  const armed = ownUnits(selection, player).filter((u) => !UNARMED.includes(u.unitClass));
  return isNonNegativeInteger(targetId) ? unitsCommand("attack", armed, { targetId }) : undefined;
}

function harvestOrder(
  selection: readonly SelectedUnit[],
  cell: Cell,
  player: number,
): GameCommand | undefined {
  if (!isCell(cell)) return undefined;
  const harvesters = ownUnits(selection, player).filter((u) => u.unitClass === "harvester");
  return unitsCommand("harvest", harvesters, { x: cell.x, y: cell.y });
}

function soleLifter(selection: readonly SelectedUnit[], player: number): SelectedUnit | undefined {
  const own = ownUnits(selection, player);
  const [only] = own;
  return own.length === 1 && only.unitClass === "air" ? only : undefined;
}

function pickupOrder(
  selection: readonly SelectedUnit[],
  target: Extract<ClickTarget, { kind: "entity" }>,
  player: number,
): GameCommand | undefined {
  const lifter = soleLifter(selection, player);
  const carriable =
    target.owner === player &&
    target.unitClass !== undefined &&
    CARRIABLE.includes(target.unitClass) &&
    target.id !== lifter?.id;
  return lifter && carriable
    ? { type: "liftPickup", lifterId: lifter.id, targetId: target.id }
    : undefined;
}

function entityOrder(
  selection: readonly SelectedUnit[],
  target: Extract<ClickTarget, { kind: "entity" }>,
  player: number,
): GameCommand | undefined {
  return target.owner === player
    ? pickupOrder(selection, target, player)
    : attackOrder(selection, target.id, player);
}

export function contextOrder(
  selection: readonly SelectedUnit[],
  target: ClickTarget,
  player: number,
): GameCommand | undefined {
  if (target.kind === "entity") return entityOrder(selection, target, player);
  const harvest = target.kind === "glint" ? harvestOrder(selection, target, player) : undefined;
  return harvest ?? cellCommand("move", selection, target, player);
}

export function attackMoveOrder(
  selection: readonly SelectedUnit[],
  cell: Cell,
  player: number,
): GameCommand | undefined {
  return cellCommand("attackMove", selection, cell, player);
}

export function liftDropOrder(
  selection: readonly SelectedUnit[],
  cell: Cell,
  player: number,
): GameCommand | undefined {
  const lifter = soleLifter(selection, player);
  return lifter && isCell(cell)
    ? { type: "liftDrop", lifterId: lifter.id, x: cell.x, y: cell.y }
    : undefined;
}

export function stopOrder(
  selection: readonly SelectedUnit[],
  player: number,
): GameCommand | undefined {
  return unitsCommand("stop", ownUnits(selection, player), {});
}

export function holdOrder(
  selection: readonly SelectedUnit[],
  player: number,
): GameCommand | undefined {
  return unitsCommand("holdPosition", ownUnits(selection, player), {});
}
