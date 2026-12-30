import { rayBoxDistance, type Box3 } from "../render/rayBox";
import type { ScreenRay } from "../render/scenePicking";
import { EntityKind } from "../sim/defs";
import type { SnapshotMessage } from "./protocol";
import type { ShapeResolver } from "./shapeResolver";

export interface HoverView {
  readonly snapshot: SnapshotMessage;
  readonly shapeOf: ShapeResolver;
}

const BODY_HEIGHT = 1;
const UNIT_HALF_SIDE = 0.7;

function structureBox(x: number, y: number, w: number, h: number): Box3 {
  const x0 = Math.floor(x);
  const z0 = Math.floor(y);
  return { min: { x: x0, y: 0, z: z0 }, max: { x: x0 + w, y: BODY_HEIGHT, z: z0 + h } };
}

function unitBox(x: number, y: number): Box3 {
  return {
    min: { x: x - UNIT_HALF_SIDE, y: 0, z: y - UNIT_HALF_SIDE },
    max: { x: x + UNIT_HALF_SIDE, y: BODY_HEIGHT, z: y + UNIT_HALF_SIDE },
  };
}

function boxOf(view: HoverView, row: number): Box3 {
  const { x, y, def, kind } = view.snapshot.entities;
  const footprint = view.shapeOf(def[row], kind[row]).footprint;
  const isStructure = kind[row] === EntityKind.structure && footprint !== undefined;
  return isStructure
    ? structureBox(x[row], y[row], footprint.w, footprint.h)
    : unitBox(x[row], y[row]);
}

export function entityUnderRay(view: HoverView, ray: ScreenRay): number | undefined {
  const { id } = view.snapshot.entities;
  let nearest: number | undefined;
  let nearestAt = Infinity;
  for (let row = 0; row < id.length; row++) {
    const at = rayBoxDistance(ray.origin, ray.direction, boxOf(view, row));
    if (at !== undefined && at < nearestAt) {
      nearestAt = at;
      nearest = id[row];
    }
  }
  return nearest;
}
