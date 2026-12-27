import type { RenderEntities } from "../render/entityLayer";
import type { FrameView } from "./interp";
import type { ShapeResolver } from "./shapeResolver";
import { ownerFromWire, type SnapshotMessage } from "./protocol";

function positionOf(view: FrameView, id: number): { x: number; y: number } {
  const position = view.positions.get(id);
  if (!position) throw new Error(`entity ${String(id)} is in the snapshot but not the frame view`);
  return position;
}

export function snapshotToRenderEntities(
  snapshot: SnapshotMessage,
  view: FrameView,
  shapeOf: ShapeResolver,
): RenderEntities {
  const { id, owner, def, kind } = snapshot.entities;
  const positions = Array.from(id, (entityId) => positionOf(view, entityId));
  return {
    id: Array.from(id),
    x: positions.map((p) => p.x),
    y: positions.map((p) => p.y),
    owner: Array.from(owner, ownerFromWire),
    shape: Array.from(id, (_, row) => shapeOf(def[row], kind[row])),
    moving: Array.from(id, (entityId) => view.moving.has(entityId)),
  };
}
