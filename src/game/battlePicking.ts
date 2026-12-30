import { shapeCentre } from "../render/entityShape";
import { clickSelect, type Cell, type ScreenPoint } from "../render/picking";
import type { GroundProjector } from "../render/scenePicking";
import { EntityKind } from "../sim/defs";
import { GLINT_CODE } from "../sim/terrain";
import type { PixelPoint } from "../ui/canvasPointer";
import { selectedUnitFromDef, type ClickTarget, type SelectedUnit } from "../ui/commands";
import type { LevelTerrain } from "./levelTerrain";
import { ownerFromWire, type SnapshotMessage } from "./protocol";
import type { ShapeResolver } from "./shapeResolver";
import type { UnitDefLookup } from "./unitDefLookup";

export interface PickingView {
  readonly snapshot: SnapshotMessage;
  readonly project: GroundProjector;
  readonly shapeOf: ShapeResolver;
  readonly unitDefOf: UnitDefLookup;
  readonly isRefinery: (def: number) => boolean;
}

const CLICK_TOLERANCE_PX = 12;

function pointAt(view: PickingView, row: number): ScreenPoint | undefined {
  const { id, owner, x, y, def, kind } = view.snapshot.entities;
  const centre = shapeCentre(view.shapeOf(def[row], kind[row]), x[row], y[row]);
  const at = view.project({ x: centre.x, z: centre.y });
  if (!at) return undefined;
  return { id: id[row], sx: at.sx, sy: at.sy, owner: ownerFromWire(owner[row]) };
}

function rowsOfKind(view: PickingView, wanted: number): number[] {
  const { id, kind } = view.snapshot.entities;
  return Array.from(id, (_, row) => row).filter((row) => kind[row] === wanted);
}

export function unitScreenPoints(view: PickingView): ScreenPoint[] {
  return rowsOfKind(view, EntityKind.unit).flatMap((row) => pointAt(view, row) ?? []);
}

export function selectedUnitById(view: PickingView, id: number): SelectedUnit | undefined {
  const { entities } = view.snapshot;
  const row = entities.id.indexOf(id);
  const def = row < 0 ? undefined : view.unitDefOf(entities.def[row], entities.kind[row]);
  return def && selectedUnitFromDef(id, ownerFromWire(entities.owner[row]), def);
}

export function targetNear(view: PickingView, pixel: PixelPoint): ClickTarget | undefined {
  const id = clickSelect(unitScreenPoints(view), pixel.sx, pixel.sy, CLICK_TOLERANCE_PX);
  if (id === null) return undefined;
  const { entities } = view.snapshot;
  const row = entities.id.indexOf(id);
  return {
    kind: "entity",
    id,
    owner: ownerFromWire(entities.owner[row]),
    unitClass: view.unitDefOf(entities.def[row], entities.kind[row])?.class,
    refinery: false,
    x: Math.floor(entities.x[row]),
    y: Math.floor(entities.y[row]),
  };
}

function covers(view: PickingView, row: number, cell: Cell): boolean {
  const { x, y, def, kind } = view.snapshot.entities;
  const footprint = view.shapeOf(def[row], kind[row]).footprint;
  const dx = cell.x - Math.floor(x[row]);
  const dy = cell.y - Math.floor(y[row]);
  return dx >= 0 && dy >= 0 && dx < (footprint?.w ?? 0) && dy < (footprint?.h ?? 0);
}

export function structureTargetAt(view: PickingView, cell: Cell): ClickTarget | undefined {
  const row = rowsOfKind(view, EntityKind.structure).find((r) => covers(view, r, cell));
  if (row === undefined) return undefined;
  const { id, owner, def } = view.snapshot.entities;
  return {
    kind: "entity",
    id: id[row],
    owner: ownerFromWire(owner[row]),
    unitClass: undefined,
    refinery: view.isRefinery(def[row]),
    x: cell.x,
    y: cell.y,
  };
}

export function ownStructureIdAt(
  view: PickingView,
  cell: Cell,
  player: number,
): number | undefined {
  const target = structureTargetAt(view, cell);
  return target?.kind === "entity" && target.owner === player ? target.id : undefined;
}

export function groundTargetAt(level: LevelTerrain, cell: Cell): ClickTarget {
  const glint = level.terrain[cell.y * level.width + cell.x] === GLINT_CODE;
  return { kind: glint ? "glint" : "ground", x: cell.x, y: cell.y };
}

export interface ScreenBounds {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export interface Viewport extends ScreenBounds {
  readonly covered?: readonly ScreenBounds[];
}

const within = (point: ScreenPoint, bounds: ScreenBounds): boolean =>
  point.sx >= bounds.left &&
  point.sx <= bounds.right &&
  point.sy >= bounds.top &&
  point.sy <= bounds.bottom;

const onScreen = (point: ScreenPoint, viewport: Viewport): boolean =>
  within(point, viewport) && !viewport.covered?.some((area) => within(point, area));

export function sameTypeOnScreen(
  view: PickingView,
  id: number,
  viewport: Viewport,
  player: number,
): number[] {
  const { entities } = view.snapshot;
  const clicked = entities.id.indexOf(id);
  if (clicked < 0 || ownerFromWire(entities.owner[clicked]) !== player) return [];
  const sameDef = new Set(
    rowsOfKind(view, EntityKind.unit)
      .filter((row) => entities.def[row] === entities.def[clicked])
      .map((row) => entities.id[row]),
  );
  return unitScreenPoints(view)
    .filter((point) => point.owner === player && sameDef.has(point.id) && onScreen(point, viewport))
    .map((point) => point.id);
}

export function unitCell(view: PickingView, id: number): Cell | undefined {
  const row = view.snapshot.entities.id.indexOf(id);
  if (row < 0) return undefined;
  return {
    x: Math.floor(view.snapshot.entities.x[row]),
    y: Math.floor(view.snapshot.entities.y[row]),
  };
}

export function groupCentre(view: PickingView, ids: readonly number[]): Cell | undefined {
  const cells = ids.flatMap((id) => unitCell(view, id) ?? []);
  if (cells.length === 0) return undefined;
  const mean = (axis: "x" | "y"): number =>
    Math.floor(cells.reduce((sum, cell) => sum + cell[axis], 0) / cells.length);
  return { x: mean("x"), y: mean("y") };
}
