import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Scene } from "@babylonjs/core/scene";
import {
  applyPan,
  applyRotate,
  applyZoom,
  centerOnCell,
  panByOffset,
  createCameraState,
  type PanInput,
  type CameraBounds,
  type CameraState,
} from "./cameraMath";
import {
  NO_PAN,
  createDragTracker,
  createEdgeTracker,
  createKeyTracker,
  listen,
  registerListeners,
} from "./cameraTrackers";

const TILT = Math.PI / 3;
const ROTATE_SPEED = Math.PI / 2;
const WHEEL_ZOOM_STEP = 0.02;
const DRAG_WORLD_PER_PIXEL_PER_ZOOM = 0.008;
const LINE_DELTA_PIXELS = 16;
const PAGE_DELTA_PIXELS = 400;
const DOM_DELTA_LINE = 1;
const DOM_DELTA_PAGE = 2;

export interface RtsCamera {
  readonly camera: ArcRotateCamera;
  readonly bounds: CameraBounds;
  state: CameraState;
}

function syncCamera(rts: RtsCamera): void {
  const { camera, state } = rts;
  camera.target.set(state.targetX, 0, state.targetZ);
  camera.alpha = Math.PI / 2 - state.rotation;
  camera.beta = TILT;
  camera.radius = state.zoom;
}

export function createRtsCamera(scene: Scene, bounds: CameraBounds): RtsCamera {
  const state = createCameraState(bounds);
  const camera = new ArcRotateCamera("rts", 0, TILT, state.zoom, Vector3.Zero(), scene);
  const rts: RtsCamera = { camera, bounds, state };
  syncCamera(rts);
  return rts;
}

const PAN_KEYS = new Map<string, PanInput>([
  ["KeyW", { right: 0, forward: 1 }],
  ["ArrowUp", { right: 0, forward: 1 }],
  ["KeyS", { right: 0, forward: -1 }],
  ["ArrowDown", { right: 0, forward: -1 }],
  ["KeyD", { right: 1, forward: 0 }],
  ["ArrowRight", { right: 1, forward: 0 }],
  ["KeyA", { right: -1, forward: 0 }],
  ["ArrowLeft", { right: -1, forward: 0 }],
]);

const ROTATE_KEYS = new Map([
  ["KeyQ", -1],
  ["KeyE", 1],
]);

export function panDirection(held: ReadonlySet<string>): PanInput {
  let right = 0;
  let forward = 0;
  for (const code of held) {
    const step = PAN_KEYS.get(code);
    if (step) {
      right += step.right;
      forward += step.forward;
    }
  }
  return { right: Math.sign(right), forward: Math.sign(forward) };
}

export function rotateDirection(held: ReadonlySet<string>): number {
  let sum = 0;
  for (const code of held) sum += ROTATE_KEYS.get(code) ?? 0;
  return Math.sign(sum);
}

function combinePan(keys: PanInput, edge: PanInput): PanInput {
  const combineAxis = (axis: keyof PanInput): number => Math.sign(keys[axis] + edge[axis]);
  return { right: combineAxis("right"), forward: combineAxis("forward") };
}

export function stepCamera(
  rts: RtsCamera,
  held: ReadonlySet<string>,
  seconds: number,
  edge: PanInput = NO_PAN,
): void {
  const input = combinePan(panDirection(held), edge);
  const panned = applyPan(rts.state, rts.bounds, input, seconds);
  rts.state = applyRotate(panned, rotateDirection(held) * ROTATE_SPEED * seconds);
  syncCamera(rts);
}

export function centerCamera(
  rts: RtsCamera,
  cell: { readonly x: number; readonly y: number },
): void {
  rts.state = centerOnCell(rts.state, rts.bounds, cell);
  syncCamera(rts);
}

export function zoomByWheel(rts: RtsCamera, pixels: number): void {
  rts.state = applyZoom(rts.state, pixels * WHEEL_ZOOM_STEP);
  syncCamera(rts);
}

function wheelPixels(deltaY: number, deltaMode: number): number {
  if (deltaMode === DOM_DELTA_LINE) return deltaY * LINE_DELTA_PIXELS;
  if (deltaMode === DOM_DELTA_PAGE) return deltaY * PAGE_DELTA_PIXELS;
  return deltaY;
}

export function dragPan(rts: RtsCamera, dx: number, dy: number): void {
  const unitsPerPixel = DRAG_WORLD_PER_PIXEL_PER_ZOOM * rts.state.zoom;
  rts.state = panByOffset(rts.state, rts.bounds, {
    right: -dx * unitsPerPixel,
    forward: dy * unitsPerPixel,
  });
  syncCamera(rts);
}

export interface CameraInput {
  step(seconds: number): void;
  dispose(): void;
}

export function bindCameraInput(rts: RtsCamera, canvas: HTMLCanvasElement): CameraInput {
  const keys = createKeyTracker(window);
  const drag = createDragTracker(canvas, window);
  const edge = createEdgeTracker(canvas);
  const trackers = [keys, drag, edge];
  const onMouseMove = (e: MouseEvent): void => {
    if (drag.current()) dragPan(rts, e.movementX, e.movementY);
  };
  const onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    zoomByWheel(rts, wheelPixels(e.deltaY, e.deltaMode));
  };
  const listeners = [
    ...trackers.flatMap((tracker) => tracker.listeners),
    listen(window, "blur", () => {
      for (const tracker of trackers) tracker.reset();
    }),
    listen(window, "mousemove", onMouseMove),
    listen(canvas, "wheel", onWheel, { passive: false }),
  ];
  const unregister = registerListeners(listeners);
  let disposed = false;
  return {
    step(seconds) {
      if (disposed) return;
      stepCamera(rts, keys.current(), seconds, drag.current() ? NO_PAN : edge.current());
    },
    dispose() {
      disposed = true;
      unregister();
    },
  };
}
