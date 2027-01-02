import { Color4 } from "@babylonjs/core/Maths/math.color";
import type { Scene } from "@babylonjs/core/scene";
import {
  createOverlayBatch,
  disposeOverlayBatch,
  publishInstances,
  reserveInstances,
  scaleInstance,
  writeInstance,
} from "./overlayBatch";
import { ringGeometry } from "./ringGeometry";
import type { RingPosition } from "./selectionLayer";

export interface LegMarkers {
  show(points: readonly RingPosition[]): void;
  dispose(): void;
}

const LEG_COLOUR = new Color4(0.45, 0.78, 0.95, 1);
const LEG_SCALE = 0.75;

export function createLegMarkers(scene: Scene): LegMarkers {
  const batch = createOverlayBatch(scene, "leg-markers", ringGeometry(), LEG_COLOUR);
  let shown = "";
  return {
    show(points) {
      const signature = points.map((point) => `${String(point.x)},${String(point.y)}`).join(";");
      if (signature === shown) return;
      shown = signature;
      reserveInstances(batch, points.length);
      points.forEach((point, slot) => {
        writeInstance(batch, slot, point.x, point.y);
        scaleInstance(batch, slot, LEG_SCALE);
      });
      publishInstances(batch, points.length);
    },
    dispose() {
      disposeOverlayBatch(batch);
    },
  };
}
