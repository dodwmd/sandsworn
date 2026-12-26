import { afterEach, describe, expect, it, vi } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import {
  MAX_ZOOM,
  MIN_ZOOM,
  applyPan,
  applyRotate,
  applyZoom,
  createCameraState,
} from "../../src/render/cameraMath";
import {
  bindCameraInput,
  createRtsCamera,
  dragPan,
  panDirection,
  rotateDirection,
  stepCamera,
  zoomByWheel,
} from "../../src/render/camera";

const bounds = { width: 64, height: 48 };

describe("cameraMath", () => {
  it("starts centred on the map", () => {
    const s = createCameraState(bounds);
    expect([s.targetX, s.targetZ]).toEqual([32, 24]);
  });
  it("clamps the target to map bounds", () => {
    const s = createCameraState(bounds);
    const far = applyPan(s, bounds, { right: 1, forward: 1 }, 1000);
    expect([far.targetX, far.targetZ]).toEqual([64, 48]);
    const near = applyPan(s, bounds, { right: -1, forward: -1 }, 1000);
    expect([near.targetX, near.targetZ]).toEqual([0, 0]);
  });
  it("clamps zoom to limits", () => {
    const s = createCameraState(bounds);
    expect(applyZoom(s, 1000).zoom).toBe(MAX_ZOOM);
    expect(applyZoom(s, -1000).zoom).toBe(MIN_ZOOM);
  });
  it("wraps rotation into [0, 2pi)", () => {
    const s = createCameraState(bounds);
    expect(applyRotate(s, -Math.PI / 2).rotation).toBeCloseTo(1.5 * Math.PI);
    expect(applyRotate(s, 3 * Math.PI).rotation).toBeCloseTo(Math.PI);
  });
  it("scales pan speed with zoom", () => {
    const s = createCameraState(bounds);
    const close = applyPan(applyZoom(s, -1000), bounds, { right: 1, forward: 0 }, 0.1);
    const far = applyPan(applyZoom(s, 1000), bounds, { right: 1, forward: 0 }, 0.1);
    expect(far.targetX - 32).toBeGreaterThan((close.targetX - 32) * 5);
  });
  it("pans relative to rotation", () => {
    const rotated = applyRotate(createCameraState(bounds), Math.PI / 2);
    const moved = applyPan(rotated, bounds, { right: 0, forward: 1 }, 0.1);
    expect(moved.targetX).toBeGreaterThan(32);
    expect(moved.targetZ).toBeCloseTo(24);
  });
});

describe("rts camera", () => {
  const make = (): ReturnType<typeof createRtsCamera> =>
    createRtsCamera(new Scene(new NullEngine()), bounds);
  it("maps keys to directions", () => {
    expect(panDirection(new Set(["KeyW", "ArrowUp", "KeyD"]))).toEqual({ right: 1, forward: 1 });
    expect(rotateDirection(new Set(["KeyE"]))).toBe(1);
  });
  it("syncs the babylon camera to state", () => {
    const rts = make();
    expect(rts.camera.target.x).toBe(32);
    zoomByWheel(rts, 100);
    expect(rts.camera.radius).toBe(rts.state.zoom);
  });
  it("steps and drags within bounds", () => {
    const rts = make();
    stepCamera(rts, new Set(["KeyW", "KeyE"]), 0.5);
    expect(rts.state.targetZ).toBeGreaterThan(24);
    expect(rts.state.rotation).toBeGreaterThan(0);
    dragPan(rts, -100000, 0);
    expect(rts.state.targetX).toBeLessThanOrEqual(64);
  });
});

describe("camera input binding", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  const fire = (target: EventTarget, type: string, props: object): void => {
    target.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), props));
  };
  it("drives the camera from keyboard, wheel and middle drag, then unbinds", () => {
    vi.useFakeTimers();
    const win = new EventTarget();
    vi.stubGlobal("window", win);
    const canvas = new EventTarget() as HTMLCanvasElement;
    const rts = createRtsCamera(new Scene(new NullEngine()), bounds);
    const unbind = bindCameraInput(rts, canvas);

    fire(win, "keydown", { code: "KeyW" });
    vi.advanceTimersByTime(100);
    expect(rts.state.targetZ).toBeGreaterThan(24);
    fire(win, "keyup", { code: "KeyW" });

    fire(canvas, "wheel", { deltaY: 100 });
    expect(rts.state.zoom).toBeGreaterThan(34);

    const x = rts.state.targetX;
    fire(canvas, "mousedown", { button: 0 });
    fire(canvas, "mousemove", { movementX: 50, movementY: 0 });
    expect(rts.state.targetX).toBe(x);
    fire(canvas, "mousedown", { button: 1 });
    fire(canvas, "mousemove", { movementX: -50, movementY: 0 });
    expect(rts.state.targetX).toBeGreaterThan(x);
    fire(win, "mouseup", {});
    fire(canvas, "mousemove", { movementX: -50, movementY: 0 });

    unbind();
    const z = rts.state.zoom;
    fire(canvas, "wheel", { deltaY: 100 });
    expect(rts.state.zoom).toBe(z);
  });
});
