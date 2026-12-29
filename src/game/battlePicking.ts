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
