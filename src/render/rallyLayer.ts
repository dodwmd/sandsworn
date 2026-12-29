import { Color4 } from "@babylonjs/core/Maths/math.color";
import type { Scene } from "@babylonjs/core/scene";
import {
  createOverlayBatch,
  disposeOverlayBatch,
  publishInstances,
  reserveInstances,
  writeInstance,
} from "./overlayBatch";
import { rallyFlagGeometry } from "./rallyFlagGeometry";

export interface RallyCell {
  readonly x: number;
  readonly y: number;
}

export interface RallyLayer {
  sync(cells: readonly RallyCell[]): void;
  dispose(): void;
}

const FLAG_COLOUR = new Color4(0.95, 0.75, 0.3, 1);
const CELL_CENTRE = 0.5;

export function createRallyLayer(scene: Scene): RallyLayer {
  const batch = createOverlayBatch(scene, "rally-flags", rallyFlagGeometry(), FLAG_COLOUR);
  let drawn = "";
  return {
    sync(cells) {
      const key = cells.map((cell) => `${String(cell.x)},${String(cell.y)}`).join(" ");
      if (key === drawn) return;
      drawn = key;
      reserveInstances(batch, cells.length);
      cells.forEach((cell, slot) => {
        writeInstance(batch, slot, cell.x + CELL_CENTRE, cell.y + CELL_CENTRE);
      });
      publishInstances(batch, cells.length);
    },
    dispose() {
      disposeOverlayBatch(batch);
    },
  };
}
