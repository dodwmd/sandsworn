import { afterEach, describe, expect, it, vi } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import {
  MAX_ZOOM,
  MIN_ZOOM,
  PAN_SPEED_PER_ZOOM,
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
import { cameraBounds, fire, setupCameraFixture } from "./helpers/cameraFixture";

const bounds = cameraBounds;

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
  it("pans diagonally at the same speed as straight", () => {
    const s = createCameraState(bounds);
    const straight = applyPan(s, bounds, { right: 1, forward: 0 }, 0.1);
    const diagonal = applyPan(s, bounds, { right: 1, forward: 1 }, 0.1);
    const travelled = Math.hypot(diagonal.targetX - 32, diagonal.targetZ - 24);
    expect(travelled).toBeCloseTo(straight.targetX - 32);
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
  it("looks the way a forward pan moves after rotating", () => {
    const rts = make();
    stepCamera(rts, new Set(["KeyE"]), 0.5);
    rts.camera.getViewMatrix(true);
    const look = rts.camera.target.subtract(rts.camera.position);
    const before = { x: rts.state.targetX, z: rts.state.targetZ };
    stepCamera(rts, new Set(["KeyW"]), 0.1);
    const moveX = rts.state.targetX - before.x;
    const moveZ = rts.state.targetZ - before.z;
    const cosine =
      (look.x * moveX + look.z * moveZ) / (Math.hypot(look.x, look.z) * Math.hypot(moveX, moveZ));
    expect(cosine).toBeCloseTo(1);
  });
  it.each([
    ["KeyD", { right: 0, forward: 1 }],
    ["KeyW", { right: 1, forward: 0 }],
  ])("keeps key %s plus a perpendicular edge input at 45 degrees", (code, edge) => {
    const rts = make();
    const { zoom } = rts.state;
    stepCamera(rts, new Set([code]), 0.1, edge);
    const dx = rts.state.targetX - 32;
    const dz = rts.state.targetZ - 24;
    expect(dx).toBeGreaterThan(0);
    expect(dx).toBeCloseTo(dz);
    expect(Math.hypot(dx, dz)).toBeCloseTo(PAN_SPEED_PER_ZOOM * zoom * 0.1);
  });
  it.each([
    ["KeyD", { right: 1, forward: 1 }],
    ["KeyW", { right: 1, forward: 1 }],
  ])("keeps key %s plus a diagonal edge input at 45 degrees", (code, edge) => {
    const rts = make();
    const { zoom } = rts.state;
    stepCamera(rts, new Set([code]), 0.1, edge);
    const dx = rts.state.targetX - 32;
    const dz = rts.state.targetZ - 24;
    expect(dx).toBeCloseTo(dz);
    expect(Math.hypot(dx, dz)).toBeCloseTo(PAN_SPEED_PER_ZOOM * zoom * 0.1);
  });
  it.each([
    ["KeyA", { right: 1, forward: 0 }],
    ["KeyD", { right: -1, forward: 0 }],
    ["KeyW", { right: 0, forward: -1 }],
    ["KeyS", { right: 0, forward: 1 }],
  ])("cancels key %s against opposing edge input", (code, edge) => {
    const rts = make();
    stepCamera(rts, new Set([code]), 0.1, edge);
    expect(rts.state.targetX).toBe(32);
    expect(rts.state.targetZ).toBe(24);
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
    vi.unstubAllGlobals();
  });
  const setup = setupCameraFixture;

  it("moves with held keys on each rendered frame", () => {
    const { win, scene, rts } = setup();
    fire(win, "keydown", { code: "KeyW" });
    scene.render();
    expect(rts.state.targetZ).toBeGreaterThan(24);
    fire(win, "keyup", { code: "KeyW" });
    const z = rts.state.targetZ;
    scene.render();
    expect(rts.state.targetZ).toBe(z);
  });
  it("moves exactly speed times zoom times elapsed seconds in a frame", () => {
    const { win, scene, rts } = setup();
    const { targetZ, zoom } = rts.state;
    fire(win, "keydown", { code: "KeyW" });
    scene.render();
    expect(rts.state.targetZ - targetZ).toBeCloseTo(PAN_SPEED_PER_ZOOM * zoom * 0.1);
  });
  it("zooms out when the wheel scrolls down", () => {
    const { canvas, rts } = setup();
    const start = rts.state.zoom;
    fire(canvas, "wheel", { deltaY: 1, deltaMode: 0 });
    expect(rts.state.zoom).toBeGreaterThan(start);
    const out = rts.state.zoom;
    fire(canvas, "wheel", { deltaY: -5, deltaMode: 0 });
    expect(rts.state.zoom).toBeLessThan(out);
  });
  it("drags vertically in the direction of the mouse movement", () => {
    const { win, canvas, rts } = setup();
    const z = rts.state.targetZ;
    fire(canvas, "mousedown", { button: 1 });
    fire(win, "mousemove", { movementX: 0, movementY: 50 });
    expect(rts.state.targetZ).toBeGreaterThan(z);
    const down = rts.state.targetZ;
    fire(win, "mousemove", { movementX: 0, movementY: -100 });
    expect(rts.state.targetZ).toBeLessThan(down);
  });
  it("drags further when zoomed out than zoomed in", () => {
    const dragDistance = (zoomDelta: number): number => {
      const { win, canvas, rts } = setup();
      rts.state = applyZoom(rts.state, zoomDelta);
      const x = rts.state.targetX;
      fire(canvas, "mousedown", { button: 1 });
      fire(win, "mousemove", { movementX: -5, movementY: 0 });
      return rts.state.targetX - x;
    };
    expect(dragDistance(1000)).toBeGreaterThan(dragDistance(-1000) * 5);
  });
  it("zooms with the wheel, scaled by deltaMode", () => {
    const { canvas, rts } = setup();
    const start = rts.state.zoom;
    const wheel = fire(canvas, "wheel", { deltaY: 1, deltaMode: 0 });
    expect(wheel.defaultPrevented).toBe(true);
    const pixel = rts.state.zoom - start;
    const mid = rts.state.zoom;
    fire(canvas, "wheel", { deltaY: 1, deltaMode: 1 });
    expect(rts.state.zoom - mid).toBeCloseTo(pixel * 16);
    const afterLine = rts.state.zoom;
    fire(canvas, "wheel", { deltaY: 1, deltaMode: 2 });
    expect(rts.state.zoom - afterLine).toBeCloseTo(pixel * 400);
  });
  it("drags with the middle button only and stops on mouseup", () => {
    const { win, canvas, rts } = setup();
    const x = rts.state.targetX;
    fire(canvas, "mousedown", { button: 0 });
    fire(win, "mousemove", { movementX: 50, movementY: 0 });
    expect(rts.state.targetX).toBe(x);
    const down = fire(canvas, "mousedown", { button: 1 });
    expect(down.defaultPrevented).toBe(true);
    fire(win, "mousemove", { movementX: -50, movementY: 0 });
    const dragged = rts.state.targetX;
    expect(dragged).toBeGreaterThan(x);
    fire(win, "mouseup", {});
    fire(win, "mousemove", { movementX: -50, movementY: 0 });
    expect(rts.state.targetX).toBe(dragged);
  });
  it("does not prevent default for other buttons", () => {
    const { canvas } = setup();
    expect(fire(canvas, "mousedown", { button: 0 }).defaultPrevented).toBe(false);
  });
  it("clears held keys on window blur", () => {
    const { win, scene, rts } = setup();
    fire(win, "keydown", { code: "KeyW" });
    fire(win, "blur", {});
    const { targetX, targetZ } = rts.state;
    scene.render();
    expect([rts.state.targetX, rts.state.targetZ]).toEqual([targetX, targetZ]);
  });
  it("ends a drag on window blur", () => {
    const { win, canvas, rts } = setup();
    fire(canvas, "mousedown", { button: 1 });
    fire(win, "blur", {});
    const { targetX } = rts.state;
    fire(win, "mousemove", { movementX: -50, movementY: 0 });
    expect(rts.state.targetX).toBe(targetX);
  });
  it("ignores all input after unbind", () => {
    const { win, canvas, scene, rts, unbind } = setup();
    fire(win, "keydown", { code: "KeyW" });
    fire(canvas, "mousedown", { button: 1 });
    unbind();
    const before = rts.state;
    fire(canvas, "wheel", { deltaY: 100, deltaMode: 0 });
    scene.render();
    fire(win, "mousemove", { movementX: -50, movementY: 0 });
    expect(rts.state).toEqual(before);
  });
  it("removes every window listener it added on unbind", () => {
    const win = new EventTarget();
    vi.stubGlobal("window", win);
    const added = vi.spyOn(win, "addEventListener");
    const removed = vi.spyOn(win, "removeEventListener");
    const scene = new Scene(new NullEngine());
    const unbind = bindCameraInput(
      createRtsCamera(scene, bounds),
      new EventTarget() as HTMLCanvasElement,
    );
    unbind();
    const types = new Set(added.mock.calls.map(([type]) => type));
    expect(types).toEqual(new Set(["blur", "keydown", "keyup", "mousemove", "mouseup"]));
    for (const args of added.mock.calls) {
      expect(removed).toHaveBeenCalledWith(...args);
    }
  });
  it("removes every canvas listener it added on unbind", () => {
    vi.stubGlobal("window", new EventTarget());
    const canvas = new EventTarget() as HTMLCanvasElement;
    const added = vi.spyOn(canvas, "addEventListener");
    const removed = vi.spyOn(canvas, "removeEventListener");
    const unbind = bindCameraInput(createRtsCamera(new Scene(new NullEngine()), bounds), canvas);
    unbind();
    const types = new Set(added.mock.calls.map(([type]) => type));
    expect(types).toEqual(new Set(["wheel", "mousedown", "pointermove", "pointerleave"]));
    for (const args of added.mock.calls) {
      expect(removed).toHaveBeenCalledWith(...args);
    }
  });
  it("registers the wheel listener as non-passive so preventDefault works", () => {
    vi.stubGlobal("window", new EventTarget());
    const canvas = new EventTarget() as HTMLCanvasElement;
    const added = vi.spyOn(canvas, "addEventListener");
    bindCameraInput(createRtsCamera(new Scene(new NullEngine()), bounds), canvas);
    expect(added).toHaveBeenCalledWith("wheel", expect.any(Function), { passive: false });
  });
  it("keeps dragging off-canvas until the button is released", () => {
    const { win, canvas, rts } = setup();
    fire(canvas, "mousedown", { button: 1 });
    const x = rts.state.targetX;
    fire(win, "mousemove", { movementX: -50, movementY: 0 });
    expect(rts.state.targetX).toBeGreaterThan(x);
  });
});
