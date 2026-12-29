import { Color4 } from "@babylonjs/core/Maths/math.color";
import type { Scene } from "@babylonjs/core/scene";
import {
  createOverlayBatch,
  disposeOverlayBatch,
  isInstanceAt,
  publishInstances,
  reserveInstances,
  scaleInstance,
  writeInstance,
} from "./overlayBatch";
import { ringGeometry } from "./ringGeometry";

export interface RingPosition {
  readonly x: number;
  readonly y: number;
}

export interface SelectionLayer {
  sync(ids: readonly number[], positions: ReadonlyMap<number, RingPosition>): void;
  dispose(): void;
}

const RING_COLOUR = new Color4(0.48, 0.83, 0.54, 1);
export const RING_SCALE = 1.3;

export function createSelectionLayer(scene: Scene): SelectionLayer {
  const batch = createOverlayBatch(scene, "selection-rings", ringGeometry(), RING_COLOUR);
  let drawn = 0;
  return {
    sync(ids, positions) {
      reserveInstances(batch, ids.length);
      let count = 0;
      let changed = false;
      for (const id of ids) {
        const position = positions.get(id);
        if (!position) continue;
        if (!isInstanceAt(batch, count, position.x, position.y)) {
          writeInstance(batch, count, position.x, position.y);
          scaleInstance(batch, count, RING_SCALE);
          changed = true;
        }
        count++;
      }
      if (!changed && count === drawn) return;
      drawn = count;
      publishInstances(batch, count);
    },
    dispose() {
      disposeOverlayBatch(batch);
    },
  };
}
