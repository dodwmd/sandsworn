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
}

const CLICK_TOLERANCE_PX = 12;

function centreOf(view: PickingView, row: number): { x: number; y: number } {
  const { x, y, def, kind } = view.snapshot.entities;
  const footprint = view.shapeOf(def[row], kind[row]).footprint;
  return { x: x[row] + (footprint?.w ?? 0) / 2, y: y[row] + (footprint?.h ?? 0) / 2 };
}

function pointAt(view: PickingView, row: number): ScreenPoint | undefined {
  const centre = centreOf(view, row);
  const at = view.project({ x: centre.x, z: centre.y });
  if (!at) return undefined;
  const { id, owner } = view.snapshot.entities;
  return { id: id[row], sx: at.sx, sy: at.sy, owner: ownerFromWire(owner[row]) };
}

function entityPoints(view: PickingView, only?: number): ScreenPoint[] {
  const { id, kind } = view.snapshot.entities;
  return Array.from(id, (_, row) => row)
    .filter((row) => only === undefined || kind[row] === only)
    .flatMap((row) => pointAt(view, row) ?? []);
}

export function unitScreenPoints(view: PickingView): ScreenPoint[] {
  return entityPoints(view, EntityKind.unit);
}

export function selectedUnitById(view: PickingView, id: number): SelectedUnit | undefined {
  const { entities } = view.snapshot;
  const row = entities.id.indexOf(id);
  const def = row < 0 ? undefined : view.unitDefOf(entities.def[row], entities.kind[row]);
  return def && selectedUnitFromDef(id, ownerFromWire(entities.owner[row]), def);
}

export function targetNear(view: PickingView, pixel: PixelPoint): ClickTarget | undefined {
  const id = clickSelect(entityPoints(view), pixel.sx, pixel.sy, CLICK_TOLERANCE_PX);
  if (id === null) return undefined;
  const { entities } = view.snapshot;
  const row = entities.id.indexOf(id);
  return {
    kind: "entity",
    id,
    owner: ownerFromWire(entities.owner[row]),
    unitClass: view.unitDefOf(entities.def[row], entities.kind[row])?.class,
    x: Math.floor(entities.x[row]),
    y: Math.floor(entities.y[row]),
  };
}

export function groundTargetAt(level: LevelTerrain, cell: Cell): ClickTarget {
  const glint = level.terrain[cell.y * level.width + cell.x] === GLINT_CODE;
  return { kind: glint ? "glint" : "ground", x: cell.x, y: cell.y };
}
