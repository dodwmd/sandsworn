export interface CameraState {
  readonly targetX: number;
  readonly targetZ: number;
  readonly zoom: number;
  readonly rotation: number;
}

export interface CameraBounds {
  readonly width: number;
  readonly height: number;
}

export interface PanInput {
  readonly right: number;
  readonly forward: number;
}

export interface PointerPosition {
  readonly x: number;
  readonly y: number;
}

export interface Viewport {
  readonly width: number;
  readonly height: number;
}

export const EDGE_PAN_MARGIN = 8;
export const MIN_ZOOM = 8;
export const MAX_ZOOM = 60;
export const PAN_SPEED_PER_ZOOM = 0.8;

const FULL_TURN = Math.PI * 2;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function edgeAxis(position: number, extent: number): number {
  if (position < EDGE_PAN_MARGIN) return -1;
  return position > extent - EDGE_PAN_MARGIN ? 1 : 0;
}

export function edgePanInput(pointer: PointerPosition, viewport: Viewport): PanInput {
  return {
    right: edgeAxis(pointer.x, viewport.width),
    forward: edgeAxis(viewport.height - pointer.y, viewport.height),
  };
}

export function createCameraState(bounds: CameraBounds): CameraState {
  return {
    targetX: bounds.width / 2,
    targetZ: bounds.height / 2,
    zoom: (MIN_ZOOM + MAX_ZOOM) / 2,
    rotation: 0,
  };
}

export function panByOffset(
  state: CameraState,
  bounds: CameraBounds,
  offset: PanInput,
): CameraState {
  const sin = Math.sin(state.rotation);
  const cos = Math.cos(state.rotation);
  const dx = offset.right * cos - offset.forward * sin;
  const dz = -offset.forward * cos - offset.right * sin;
  return {
    ...state,
    targetX: clamp(state.targetX + dx, 0, bounds.width),
    targetZ: clamp(state.targetZ + dz, 0, bounds.height),
  };
}

export function applyPan(
  state: CameraState,
  bounds: CameraBounds,
  input: PanInput,
  seconds: number,
): CameraState {
  const length = Math.hypot(input.right, input.forward);
  if (length === 0) return state;
  const distance = (PAN_SPEED_PER_ZOOM * state.zoom * seconds) / length;
  return panByOffset(state, bounds, {
    right: input.right * distance,
    forward: input.forward * distance,
  });
}

export function applyZoom(state: CameraState, delta: number): CameraState {
  return { ...state, zoom: clamp(state.zoom + delta, MIN_ZOOM, MAX_ZOOM) };
}

export function applyRotate(state: CameraState, radians: number): CameraState {
  const wrapped = (state.rotation + radians) % FULL_TURN;
  return { ...state, rotation: wrapped < 0 ? wrapped + FULL_TURN : wrapped };
}

export function centerOnCell(
  state: CameraState,
  bounds: CameraBounds,
  cell: { readonly x: number; readonly y: number },
): CameraState {
  return {
    ...state,
    targetX: clamp(cell.x + 0.5, 0, bounds.width),
    targetZ: clamp(cell.y + 0.5, 0, bounds.height),
  };
}
