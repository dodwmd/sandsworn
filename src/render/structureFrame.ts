import { Color4 } from "@babylonjs/core/Maths/math.color";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { Scene } from "@babylonjs/core/scene";
import {
  createOverlayBatch,
  disposeOverlayBatch,
  publishInstances,
  writeInstance,
  type OverlayBatch,
} from "./overlayBatch";

export interface FrameArea {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface StructureFrame {
  show(area: FrameArea): void;
  hide(): void;
  dispose(): void;
}

type Size = Pick<FrameArea, "w" | "h">;

const FRAME_COLOUR = new Color4(0.48, 0.83, 0.54, 1);
export const FRAME_MARGIN = 0.2;
const FRAME_WIDTH = 0.18;
const LIFT = 0.05;
const CORNER_SIGNS = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
] as const;

function cornerPoints(halfW: number, halfH: number): number[] {
  return CORNER_SIGNS.flatMap(([signX, signZ]) => [signX * halfW, LIFT, signZ * halfH]);
}

function frameGeometry({ w, h }: Size): VertexData {
  const outerW = w / 2 + FRAME_MARGIN;
  const outerH = h / 2 + FRAME_MARGIN;
  const outer = cornerPoints(outerW, outerH);
  const inner = cornerPoints(outerW - FRAME_WIDTH, outerH - FRAME_WIDTH);
  const indices: number[] = [];
  CORNER_SIGNS.forEach((_, index) => {
    const next = (index + 1) % CORNER_SIGNS.length;
    const [a, b, c, d] = [index, index + CORNER_SIGNS.length, next, next + CORNER_SIGNS.length];
    indices.push(a, b, c, c, b, d);
  });
  const data = new VertexData();
  data.positions = [...outer, ...inner];
  data.normals = data.positions.map((_, i) => (i % 3 === 1 ? 1 : 0));
  data.indices = indices;
  return data;
}

export function createStructureFrame(scene: Scene): StructureFrame {
  const build = (size: Size): OverlayBatch =>
    createOverlayBatch(scene, "structure-selection", frameGeometry(size), FRAME_COLOUR);
  let size: Size = { w: 1, h: 1 };
  let batch = build(size);
  return {
    show(area) {
      if (area.w !== size.w || area.h !== size.h) {
        disposeOverlayBatch(batch);
        size = { w: area.w, h: area.h };
        batch = build(size);
      }
      writeInstance(batch, 0, area.x + area.w / 2, area.y + area.h / 2);
      publishInstances(batch, 1);
    },
    hide() {
      publishInstances(batch, 0);
    },
    dispose() {
      disposeOverlayBatch(batch);
    },
  };
}
