import type { RenderEntities } from "../render/entityLayer";
import { ownerFromWire, type SnapshotMessage } from "./protocol";

export function snapshotToRenderEntities(snapshot: SnapshotMessage): RenderEntities {
  const { id, x, y, owner, kind } = snapshot.entities;
  return {
    id: Array.from(id),
    x: Array.from(x),
    y: Array.from(y),
    owner: Array.from(owner, ownerFromWire),
    kind: Array.from(kind),
    moving: Array.from(id, () => false),
  };
}
