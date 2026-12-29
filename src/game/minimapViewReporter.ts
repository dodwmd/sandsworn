import type { GroundPoint } from "../render/cameraFootprint";
import type { CameraBounds, CameraState } from "../render/cameraMath";
import { visibleMapPolygon } from "../render/visibleMapPolygon";

interface CameraSource {
  readonly state: CameraState;
  readonly bounds: CameraBounds;
  readonly camera: { readonly fov: number };
}

interface CanvasSize {
  readonly clientWidth: number;
  readonly clientHeight: number;
}

export function createViewReporter(
  source: CameraSource,
  canvas: CanvasSize,
  setView: (corners: readonly GroundPoint[]) => void,
): () => void {
  let targetX = Number.NaN;
  let targetZ = Number.NaN;
  let zoom = Number.NaN;
  let rotation = Number.NaN;
  let aspect = Number.NaN;
  return () => {
    if (canvas.clientWidth <= 0 || canvas.clientHeight <= 0) return;
    const { state } = source;
    const nextAspect = canvas.clientWidth / canvas.clientHeight;
    const unchanged =
      state.targetX === targetX &&
      state.targetZ === targetZ &&
      state.zoom === zoom &&
      state.rotation === rotation &&
      nextAspect === aspect;
    if (unchanged) return;
    ({ targetX, targetZ, zoom, rotation } = state);
    aspect = nextAspect;
    setView(visibleMapPolygon(state, source.camera.fov, nextAspect, source.bounds));
  };
}
