import { describe, expect, it } from "vitest";
import { groundFootprint, MAX_REACH } from "../../src/render/cameraFootprint";
import { createCameraState, type CameraState } from "../../src/render/cameraMath";

const FOV = 0.8;
const ASPECT = 16 / 9;
const state: CameraState = { ...createCameraState({ width: 96, height: 96 }), zoom: 30 };

function areaOf(corners: readonly { x: number; y: number }[]): number {
  let twice = 0;
  corners.forEach((a, i) => {
    const b = corners[(i + 1) % corners.length];
    twice += a.x * b.y - b.x * a.y;
  });
  return Math.abs(twice) / 2;
}

describe("groundFootprint", () => {
  it("returns four corners: top left, top right, bottom right, bottom left", () => {
    const [topLeft, topRight, bottomRight, bottomLeft] = groundFootprint(state, FOV, ASPECT);
    expect(topLeft.x).toBeLessThan(topRight.x);
    expect(bottomLeft.x).toBeLessThan(bottomRight.x);
    expect(topLeft.y).toBeLessThan(bottomLeft.y);
  });

  it("is a trapezoid centred on the target: wider at the far edge than the near edge", () => {
    const [topLeft, topRight, bottomRight, bottomLeft] = groundFootprint(state, FOV, ASPECT);
    expect((topLeft.x + topRight.x) / 2).toBeCloseTo(state.targetX);
    expect((bottomLeft.x + bottomRight.x) / 2).toBeCloseTo(state.targetX);
    expect(topRight.x - topLeft.x).toBeGreaterThan(bottomRight.x - bottomLeft.x);
    expect(bottomLeft.y).toBeGreaterThan(state.targetZ);
    expect(topLeft.y).toBeLessThan(state.targetZ);
  });

  it("shrinks when zoomed in", () => {
    const close = groundFootprint({ ...state, zoom: 15 }, FOV, ASPECT);
    expect(areaOf(close)).toBeLessThan(areaOf(groundFootprint(state, FOV, ASPECT)));
  });

  it("turns with the camera rotation", () => {
    const turned = groundFootprint({ ...state, rotation: Math.PI / 2 }, FOV, ASPECT);
    const [topLeft, , , bottomLeft] = turned;
    expect(topLeft.x).toBeLessThan(bottomLeft.x);
    expect(areaOf(turned)).toBeCloseTo(areaOf(groundFootprint(state, FOV, ASPECT)));
  });

  it("never reaches further than the horizon cap", () => {
    const far = groundFootprint({ ...state, zoom: 48 }, FOV, ASPECT);
    for (const corner of far) {
      expect(Math.hypot(corner.x - state.targetX, corner.y - state.targetZ)).toBeLessThan(
        MAX_REACH * 2,
      );
    }
  });

  it("puts the top corners at the cap when the view reaches past the horizon", () => {
    const [topLeft, topRight] = groundFootprint(state, 1.6, ASPECT);
    expect(topRight.x - topLeft.x).toBeGreaterThan(MAX_REACH);
    expect(topLeft.y).toBeLessThan(state.targetZ - MAX_REACH / 2);
  });
});
