import { TILT, type CameraState } from "./cameraMath";

export interface GroundPoint {
  readonly x: number;
  readonly y: number;
}

export const MAX_REACH = 60;

const CORNERS_NDC: readonly (readonly [number, number])[] = [
  [-1, 1],
  [1, 1],
  [1, -1],
  [-1, -1],
];

function groundOffset(
  [nx, ny]: readonly [number, number],
  state: CameraState,
  fov: number,
  aspect: number,
): { readonly right: number; readonly forward: number } {
  const pitch = Math.PI / 2 - TILT;
  const half = Math.tan(fov / 2);
  const height = state.zoom * Math.cos(TILT);
  const back = state.zoom * Math.sin(TILT);
  const down = Math.sin(pitch) - ny * half * Math.cos(pitch);
  const along = Math.cos(pitch) + ny * half * Math.sin(pitch);
  const reach = down > 0 ? Math.min(height / down, MAX_REACH) : MAX_REACH;
  return { right: reach * nx * half * aspect, forward: reach * along - back };
}

export function groundFootprint(
  state: CameraState,
  fov: number,
  aspect: number,
): readonly GroundPoint[] {
  const sin = Math.sin(state.rotation);
  const cos = Math.cos(state.rotation);
  return CORNERS_NDC.map((ndc) => {
    const { right, forward } = groundOffset(ndc, state, fov, aspect);
    return {
      x: state.targetX + right * cos - forward * sin,
      y: state.targetZ - forward * cos - right * sin,
    };
  });
}
