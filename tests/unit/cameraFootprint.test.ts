import { describe, expect, it } from "vitest";
import { groundFootprint } from "../../src/render/cameraFootprint";
import { createCameraState, TILT, type CameraState } from "../../src/render/cameraMath";

const FOV = 0.8;
const ASPECT = 16 / 9;
const CAP = 60;
const state: CameraState = { ...createCameraState({ width: 96, height: 96 }), zoom: 30 };

function areaOf(corners: readonly { x: number; y: number }[]): number {
  let twice = 0;
  corners.forEach((a, i) => {
    const b = corners[(i + 1) % corners.length];
    twice += a.x * b.y - b.x * a.y;
  });
  return Math.abs(twice) / 2;
}

function rayHit(
  zoom: number,
  fov: number,
  aspect: number,
  ndc: readonly [number, number],
): { x: number; z: number } {
  const pitch = Math.PI / 2 - TILT;
  const eye = { y: zoom * Math.cos(TILT), z: zoom * Math.sin(TILT) };
  const half = Math.tan(fov / 2);
  const dirY = -Math.sin(pitch) + ndc[1] * half * Math.cos(pitch);
  const dirZ = -Math.cos(pitch) - ndc[1] * half * Math.sin(pitch);
  const t = -eye.y / dirY;
  return { x: t * ndc[0] * half * aspect, z: eye.z + t * dirZ };
}

describe("groundFootprint", () => {
  it.each([
    ["near corners", 2, [1, -1]],
    ["far corners", 1, [1, 1]],
  ] as const)("puts the %s where the camera rays meet the ground", (_name, index, ndc) => {
    const corners = groundFootprint(state, FOV, ASPECT);
    const hit = rayHit(state.zoom, FOV, ASPECT, ndc);
    expect(corners[index].x).toBeCloseTo(state.targetX + hit.x, 6);
    expect(corners[index].y).toBeCloseTo(state.targetZ + hit.z, 6);
  });

  it("reaches the real far edge at a high zoom instead of stopping short", () => {
    const high = { ...state, zoom: 48 };
    const [topLeft] = groundFootprint(high, FOV, ASPECT);
    expect(topLeft.y).toBeCloseTo(high.targetZ + rayHit(48, FOV, ASPECT, [-1, 1]).z, 6);
    expect(high.targetZ - topLeft.y).toBeGreaterThan(CAP);
  });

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

  it("caps the reach at 60 only when the top rays never meet the ground", () => {
    const [topLeft, topRight] = groundFootprint(state, 1.6, ASPECT);
    const half = Math.tan(0.8);
    const pitch = Math.PI / 2 - TILT;
    const forward = CAP * (Math.cos(pitch) + half * Math.sin(pitch)) - state.zoom * Math.sin(TILT);
    expect(topLeft.y).toBeCloseTo(state.targetZ - forward, 6);
    expect(topRight.x - topLeft.x).toBeCloseTo(2 * CAP * half * ASPECT, 6);
  });

  it("places the corners exactly at a quarter turn", () => {
    const turned: CameraState = { ...state, rotation: Math.PI / 2 };
    const upright = groundFootprint(state, FOV, ASPECT);
    const corners = groundFootprint(turned, FOV, ASPECT);
    upright.forEach((corner, i) => {
      const dx = corner.x - state.targetX;
      const dz = corner.y - state.targetZ;
      expect(corners[i].x).toBeCloseTo(state.targetX + dz, 6);
      expect(corners[i].y).toBeCloseTo(state.targetZ - dx, 6);
    });
  });
});
