import { Color4 } from "@babylonjs/core/Maths/math.color";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { Scene } from "@babylonjs/core/scene";
import {
  createOverlayBatch,
  disposeOverlayBatch,
  publishInstances,
  writeInstance,
} from "./overlayBatch";

export interface RallyMarker {
  show(cellX: number, cellY: number): void;
  hide(): void;
  dispose(): void;
}

const FLAG_COLOUR = new Color4(0.95, 0.2, 0.85, 1);
const CELL_CENTRE = 0.5;
const POLE_HEIGHT = 1.3;
const POLE_HALF_WIDTH = 0.04;
const PENNANT_TOP = POLE_HEIGHT;
const PENNANT_BOTTOM = 0.85;
const PENNANT_LENGTH = 0.55;
const LIFT = 0.05;

type Axis = readonly [number, number];
const ALONG_X: Axis = [1, 0];
const ALONG_Z: Axis = [0, 1];

function vertical([dx, dz]: Axis, along: number, y: number): number[] {
  return [dx * along, y, dz * along];
}

function plane(axis: Axis): { positions: number[]; indices: number[] } {
  const positions = [
    ...vertical(axis, -POLE_HALF_WIDTH, LIFT),
    ...vertical(axis, POLE_HALF_WIDTH, LIFT),
    ...vertical(axis, POLE_HALF_WIDTH, POLE_HEIGHT),
    ...vertical(axis, -POLE_HALF_WIDTH, POLE_HEIGHT),
    ...vertical(axis, POLE_HALF_WIDTH, PENNANT_TOP),
    ...vertical(axis, POLE_HALF_WIDTH + PENNANT_LENGTH, (PENNANT_TOP + PENNANT_BOTTOM) / 2),
    ...vertical(axis, POLE_HALF_WIDTH, PENNANT_BOTTOM),
  ];
  return { positions, indices: [0, 1, 2, 0, 2, 3, 4, 5, 6] };
}

function flagGeometry(): VertexData {
  const planes = [ALONG_X, ALONG_Z].map(plane);
  const data = new VertexData();
  data.positions = planes.flatMap((part) => part.positions);
  data.indices = planes.flatMap((part, index) =>
    part.indices.map((vertex) => vertex + index * (part.positions.length / 3)),
  );
  data.normals = data.positions.map((_, i) => (i % 3 === 1 ? 1 : 0));
  return data;
}

const NOWHERE = -1;

export function createRallyMarker(scene: Scene): RallyMarker {
  const batch = createOverlayBatch(scene, "rally-marker", flagGeometry(), FLAG_COLOUR);
  let shownX = NOWHERE;
  let shownY = NOWHERE;
  return {
    show(cellX, cellY) {
      if (cellX === shownX && cellY === shownY) return;
      shownX = cellX;
      shownY = cellY;
      writeInstance(batch, 0, cellX + CELL_CENTRE, cellY + CELL_CENTRE);
      publishInstances(batch, 1);
    },
    hide() {
      if (shownX === NOWHERE) return;
      shownX = NOWHERE;
      shownY = NOWHERE;
      publishInstances(batch, 0);
    },
    dispose() {
      disposeOverlayBatch(batch);
    },
  };
}
