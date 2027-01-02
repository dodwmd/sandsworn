import { rayBoxDistance, type Box, type Ray } from "../render/boxRay";
import { shapeCentre } from "../render/entityShape";
import { partBoxes } from "../render/meshes";
import { clickSelect, type Cell } from "../render/picking";
import { EntityKind } from "../sim/defs";
import type { PixelPoint } from "../ui/canvasPointer";
import type { ClickTarget } from "../ui/commands";
import { unitScreenPoints, type PickingView } from "./battlePicking";
import { ownerFromWire } from "./protocol";

const NEAR_MISS_PX = 12;

function drawnBoxes(view: PickingView, row: number): Box[] {
  const { x, y, def, kind } = view.snapshot.entities;
  const shape = view.shapeOf(def[row], kind[row]);
  const centre = shapeCentre(shape, x[row], y[row]);
  return partBoxes(shape.mesh, shape.footprint).map(([x0, y0, z0, x1, y1, z1]) => ({
    min: { x: centre.x + x0, y: y0, z: centre.y + z0 },
    max: { x: centre.x + x1, y: y1, z: centre.y + z1 },
  }));
}

function nearestDrawn(view: PickingView, ray: Ray): number | undefined {
  let nearest: number | undefined;
  let nearestAt = Infinity;
  const { id, carriedBy } = view.snapshot.entities;
  for (let row = 0; row < id.length; row++) {
    if (carriedBy[row] >= 0) continue;
    for (const box of drawnBoxes(view, row)) {
      const at = rayBoxDistance(ray.origin, ray.direction, box);
      if (at !== undefined && at < nearestAt) {
        nearestAt = at;
        nearest = row;
      }
    }
  }
  return nearest;
}

function nearestUnitPoint(view: PickingView, pixel: PixelPoint): number | undefined {
  const id = clickSelect(unitScreenPoints(view), pixel.sx, pixel.sy, NEAR_MISS_PX);
  const row = id === null ? -1 : view.snapshot.entities.id.indexOf(id);
  return row < 0 ? undefined : row;
}

export function entityRowAt(view: PickingView, ray: Ray, pixel: PixelPoint): number | undefined {
  return nearestDrawn(view, ray) ?? nearestUnitPoint(view, pixel);
}

export function isStructureRow(view: PickingView, row: number): boolean {
  return view.snapshot.entities.kind[row] === EntityKind.structure;
}

export function clickTargetOf(view: PickingView, row: number, cell: Cell | null): ClickTarget {
  const { id, owner, x, y, def, kind } = view.snapshot.entities;
  const structure = kind[row] === EntityKind.structure;
  return {
    kind: "entity",
    id: id[row],
    owner: ownerFromWire(owner[row]),
    unitClass: structure ? undefined : view.unitDefOf(def[row], kind[row])?.class,
    refinery: structure && view.isRefinery(def[row]),
    x: structure && cell ? cell.x : Math.floor(x[row]),
    y: structure && cell ? cell.y : Math.floor(y[row]),
  };
}
