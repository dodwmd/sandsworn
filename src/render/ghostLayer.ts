import { Color4 } from "@babylonjs/core/Maths/math.color";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { Scene } from "@babylonjs/core/scene";
import type { GhostCell } from "./ghost";
import {
  createOverlayBatch,
  disposeOverlayBatch,
  publishInstances,
  reserveInstances,
  writeInstance,
  type OverlayBatch,
} from "./overlayBatch";

export interface GhostLayer {
  show(cells: readonly GhostCell[]): void;
  hide(): void;
  dispose(): void;
}

const LIFT = 0.04;
const OVERLAY_GROUP = 1;
const ALPHA = 0.5;
const INVALID_ALPHA = 0.7;
const VALID_COLOUR = new Color4(0.2, 0.9, 0.3, ALPHA);
const INVALID_COLOUR = new Color4(1, 0.1, 0.7, INVALID_ALPHA);

function quadGeometry(): VertexData {
  const data = new VertexData();
  data.positions = [0, LIFT, 0, 1, LIFT, 0, 0, LIFT, 1, 1, LIFT, 1];
  data.normals = [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0];
  data.indices = [0, 2, 1, 1, 2, 3];
  return data;
}

function writeCells(batch: OverlayBatch, cells: readonly GhostCell[]): void {
  reserveInstances(batch, cells.length);
  cells.forEach((cell, slot) => {
    writeInstance(batch, slot, cell.x, cell.y);
  });
  publishInstances(batch, cells.length);
}

export function createGhostLayer(scene: Scene): GhostLayer {
  const valid = createOverlayBatch(scene, "ghost-valid", quadGeometry(), VALID_COLOUR);
  const invalid = createOverlayBatch(scene, "ghost-invalid", quadGeometry(), INVALID_COLOUR);
  valid.mesh.renderingGroupId = OVERLAY_GROUP;
  invalid.mesh.renderingGroupId = OVERLAY_GROUP;
  const show = (cells: readonly GhostCell[]): void => {
    writeCells(
      valid,
      cells.filter((cell) => cell.valid),
    );
    writeCells(
      invalid,
      cells.filter((cell) => !cell.valid),
    );
  };
  return {
    show,
    hide() {
      show([]);
    },
    dispose() {
      disposeOverlayBatch(valid);
      disposeOverlayBatch(invalid);
    },
  };
}
