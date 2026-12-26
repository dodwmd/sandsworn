import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Scene } from "@babylonjs/core/scene";
import {
  applyPan,
  applyRotate,
  applyZoom,
  createCameraState,
  type PanInput,
  type CameraBounds,
  type CameraState,
} from "./cameraMath";

const TILT = Math.PI / 3;
const ROTATE_SPEED = Math.PI / 2;
const WHEEL_ZOOM_STEP = 0.02;
const DRAG_PAN_SCALE = 0.01;
const MIDDLE_BUTTON = 1;

export interface RtsCamera {
  readonly camera: ArcRotateCamera;
  readonly bounds: CameraBounds;
  state: CameraState;
}

function syncCamera(rts: RtsCamera): void {
  const { camera, state } = rts;
  camera.target.set(state.targetX, 0, state.targetZ);
  camera.alpha = -Math.PI / 2 - state.rotation;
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

export function stepCamera(rts: RtsCamera, held: ReadonlySet<string>, seconds: number): void {
  const panned = applyPan(rts.state, rts.bounds, panDirection(held), seconds);
  rts.state = applyRotate(panned, rotateDirection(held) * ROTATE_SPEED * seconds);
  syncCamera(rts);
}

export function zoomByWheel(rts: RtsCamera, deltaY: number): void {
  rts.state = applyZoom(rts.state, deltaY * WHEEL_ZOOM_STEP);
  syncCamera(rts);
}

export function dragPan(rts: RtsCamera, dx: number, dy: number): void {
  rts.state = applyPan(rts.state, rts.bounds, { right: -dx, forward: dy }, DRAG_PAN_SCALE);
  syncCamera(rts);
}

export function bindCameraInput(rts: RtsCamera, canvas: HTMLCanvasElement): () => void {
  const held = new Set<string>();
  let dragging = false;
  let last = performance.now();
  const onKeyDown = (e: KeyboardEvent): void => {
    held.add(e.code);
  };
  const onKeyUp = (e: KeyboardEvent): void => {
    held.delete(e.code);
  };
  const onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    zoomByWheel(rts, e.deltaY);
  };
  const onMouseDown = (e: MouseEvent): void => {
    dragging = e.button === MIDDLE_BUTTON;
  };
  const onMouseUp = (): void => {
    dragging = false;
  };
  const onMouseMove = (e: MouseEvent): void => {
    if (dragging) dragPan(rts, e.movementX, e.movementY);
  };
  const tick = setInterval(() => {
    const now = performance.now();
    stepCamera(rts, held, (now - last) / 1000);
    last = now;
  }, 16);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("mouseup", onMouseUp);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  canvas.addEventListener("mousedown", onMouseDown);
  canvas.addEventListener("mousemove", onMouseMove);
  return () => {
    clearInterval(tick);
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    window.removeEventListener("mouseup", onMouseUp);
    canvas.removeEventListener("wheel", onWheel);
    canvas.removeEventListener("mousedown", onMouseDown);
    canvas.removeEventListener("mousemove", onMouseMove);
  };
}
