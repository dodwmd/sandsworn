import { Color4 } from "@babylonjs/core/Maths/math.color";
import type { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import type { Scene } from "@babylonjs/core/scene";
import {
  createOverlayBatch,
  disposeOverlayBatch,
  publishInstances,
  scaleInstance,
  writeInstance,
} from "./overlayBatch";
import { ringGeometry } from "./ringGeometry";

export interface DestinationMarker {
  flash(cellX: number, cellY: number): void;
  step(deltaSeconds: number): void;
  dispose(): void;
}

export interface MarkerLook {
  readonly scale: number;
  readonly alpha: number;
}

export const MARKER_SECONDS = 0.8;
export const START_SCALE = 2;
export const END_SCALE = 0.9;
const CELL_CENTRE = 0.5;

export function markerLook(age: number): MarkerLook | undefined {
  if (age >= MARKER_SECONDS) return undefined;
  const progress = Math.max(0, age) / MARKER_SECONDS;
  return { scale: START_SCALE + (END_SCALE - START_SCALE) * progress, alpha: 1 - progress };
}

export function createDestinationMarker(scene: Scene): DestinationMarker {
  const colour = new Color4(0.95, 0.75, 0.3, 1);
  const batch = createOverlayBatch(scene, "destination-marker", ringGeometry(), colour);
  const material = batch.mesh.material as ShaderMaterial;
  let age = MARKER_SECONDS;
  const draw = (): void => {
    const look = markerLook(age);
    if (look) {
      colour.a = look.alpha;
      material.setColor4("tint", colour);
      scaleInstance(batch, 0, look.scale);
    }
    publishInstances(batch, look ? 1 : 0);
  };
  return {
    flash(cellX, cellY) {
      writeInstance(batch, 0, cellX + CELL_CENTRE, cellY + CELL_CENTRE);
      age = 0;
      draw();
    },
    step(deltaSeconds) {
      if (age >= MARKER_SECONDS) return;
      age += deltaSeconds;
      draw();
    },
    dispose() {
      disposeOverlayBatch(batch);
    },
  };
}
