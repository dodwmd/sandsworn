import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Observer } from "@babylonjs/core/Misc/observable";
import type { Scene } from "@babylonjs/core/scene";
import {
  applyPan,
  applyRotate,
  applyZoom,
  panByOffset,
  createCameraState,
  type PanInput,
  type CameraBounds,
  type CameraState,
} from "./cameraMath";

const TILT = Math.PI / 3;
const ROTATE_SPEED = Math.PI / 2;
const WHEEL_ZOOM_STEP = 0.02;
const DRAG_WORLD_PER_PIXEL_PER_ZOOM = 0.008;
const LINE_DELTA_PIXELS = 16;
const PAGE_DELTA_PIXELS = 400;
const DOM_DELTA_LINE = 1;
const DOM_DELTA_PAGE = 2;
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

export function bindCameraInput(rts: RtsCamera, canvas: HTMLCanvasElement): () => void {
  const held = new Set<string>();
  let dragging = false;
  const scene = rts.camera.getScene();
  const onKeyDown = (e: KeyboardEvent): void => {
    held.add(e.code);
  };
  const onKeyUp = (e: KeyboardEvent): void => {
    held.delete(e.code);
  };
  const onBlur = (): void => {
    held.clear();
    dragging = false;
  };
  const onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    zoomByWheel(rts, wheelPixels(e.deltaY, e.deltaMode));
  };
  const onMouseDown = (e: MouseEvent): void => {
    dragging = e.button === MIDDLE_BUTTON;
    if (dragging) e.preventDefault();
  };
  const onMouseUp = (): void => {
    dragging = false;
  };
  const onMouseMove = (e: MouseEvent): void => {
    if (dragging) dragPan(rts, e.movementX, e.movementY);
  };
  const frame: Observer<Scene> = scene.onBeforeRenderObservable.add(() => {
    stepCamera(rts, held, scene.getEngine().getDeltaTime() / 1000);
  });
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onBlur);
  window.addEventListener("mouseup", onMouseUp);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  canvas.addEventListener("mousedown", onMouseDown);
  canvas.addEventListener("mousemove", onMouseMove);
  return () => {
    scene.onBeforeRenderObservable.remove(frame);
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    window.removeEventListener("blur", onBlur);
    window.removeEventListener("mouseup", onMouseUp);
    canvas.removeEventListener("wheel", onWheel);
    canvas.removeEventListener("mousedown", onMouseDown);
    canvas.removeEventListener("mousemove", onMouseMove);
  };
}
