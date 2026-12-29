import { afterEach, describe, expect, it, vi } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { centerOnCell, createCameraState, edgeInset } from "../../src/render/cameraMath";
import { centerCamera, createRtsCamera, frameCamera, panDirection } from "../../src/render/camera";
import { createRenderScene } from "../../src/render/renderScene";

const bounds = { width: 64, height: 48 };
const engines: NullEngine[] = [];

afterEach(() => {
  while (engines.length > 0) engines.pop()?.dispose();
  vi.restoreAllMocks();
});

describe("centerOnCell", () => {
  it("targets the middle of the cell, x to world x and row y to world z", () => {
    const state = centerOnCell(createCameraState(bounds), bounds, { x: 40, y: 20 });
    expect([state.targetX, state.targetZ]).toEqual([40.5, 20.5]);
  });

  it("keeps zoom and rotation", () => {
    const before = { ...createCameraState(bounds), zoom: 20, rotation: 1.25 };
    const after = centerOnCell(before, bounds, { x: 3, y: 40 });
    expect([after.zoom, after.rotation]).toEqual([20, 1.25]);
  });

  it.each([
    ["x below 0", { x: -5, y: 20 }, [true, false]],
    ["x above width", { x: 80, y: 20 }, [true, false]],
    ["y below 0", { x: 30, y: -7 }, [false, true]],
    ["y above height", { x: 30, y: 90 }, [false, true]],
  ])("clamps %s to an inset inside the map", (_edge, cell, [clampsX]) => {
    const state = centerOnCell(createCameraState(bounds), bounds, cell);
    const inset = edgeInset(state.zoom, clampsX ? bounds.width : bounds.height);
    const value = clampsX ? state.targetX : state.targetZ;
    const extent = clampsX ? bounds.width : bounds.height;
    expect(Math.min(value, extent - value)).toBeCloseTo(inset);
  });
});

describe("centerCamera", () => {
  it("moves the Babylon camera target", () => {
    const engine = new NullEngine();
    engines.push(engine);
    const rts = createRtsCamera(createRenderScene(engine), bounds);
    centerCamera(rts, { x: 9, y: 33 });
    expect([rts.camera.target.x, rts.camera.target.z]).toEqual([9.5, 33.5]);
  });
});

describe("frameCamera", () => {
  it("starts the Babylon camera on the cell at the start zoom", () => {
    const engine = new NullEngine();
    engines.push(engine);
    const rts = createRtsCamera(createRenderScene(engine), bounds, { x: 30, y: 24 });
    expect(rts.camera.radius).toBe(rts.state.zoom);
    expect(rts.camera.target.x).toBeGreaterThan(30.5);
    frameCamera(rts, { x: 20, y: 24 });
    expect(rts.camera.target.z).toBe(24.5);
  });
});

describe("hotkey layout", () => {
  it("keeps S as camera pan back and does not pan on X", () => {
    expect(panDirection(new Set(["KeyS"]))).toEqual({ right: 0, forward: -1 });
    expect(panDirection(new Set(["KeyX"]))).toEqual({ right: 0, forward: 0 });
  });

  it("keeps WASD panning", () => {
    expect(panDirection(new Set(["KeyW", "KeyD"]))).toEqual({ right: 1, forward: 1 });
    expect(panDirection(new Set(["KeyA"]))).toEqual({ right: -1, forward: 0 });
  });
});
