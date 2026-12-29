import { describe, expect, it } from "vitest";
import {
  MAX_ZOOM,
  MIN_ZOOM,
  PAN_SPEED_PER_ZOOM,
  applyPan,
  applyZoom,
  createCameraState,
  edgeInset,
  frameOnCell,
} from "../../src/render/cameraMath";

const bounds = { width: 96, height: 96 };

describe("camera clamp", () => {
  it("keeps the target an inset inside every map edge, never on the edge", () => {
    const state = createCameraState(bounds);
    const inset = edgeInset(state.zoom, 96);
    const far = applyPan(state, bounds, { right: 1, forward: 1 }, 1000);
    expect([far.targetX, far.targetZ]).toEqual([96 - inset, inset]);
    const near = applyPan(state, bounds, { right: -1, forward: -1 }, 1000);
    expect([near.targetX, near.targetZ]).toEqual([inset, 96 - inset]);
  });

  it("widens the inset as the camera zooms out, and never past the map middle", () => {
    expect(edgeInset(MAX_ZOOM, 96)).toBeGreaterThan(edgeInset(MIN_ZOOM, 96));
    expect(edgeInset(MAX_ZOOM, 20)).toBe(10);
  });

  it("pulls the target back inside when zooming out at an edge", () => {
    const edge = applyPan(createCameraState(bounds), bounds, { right: -1, forward: 0 }, 1000);
    const out = applyZoom(edge, bounds, MAX_ZOOM);
    expect(out.targetX).toBe(edgeInset(MAX_ZOOM, 96));
  });

  it("limits the zoom range to a sensible span", () => {
    const state = createCameraState(bounds);
    expect(applyZoom(state, bounds, -1000).zoom).toBe(MIN_ZOOM);
    expect(applyZoom(state, bounds, 1000).zoom).toBe(MAX_ZOOM);
    expect(MIN_ZOOM).toBeGreaterThanOrEqual(12);
    expect(MAX_ZOOM).toBeLessThanOrEqual(52);
  });
});

describe("frameOnCell", () => {
  it("starts on the cell at a close zoom, shifted so the cell sits left of the HUD column", () => {
    const state = frameOnCell(bounds, { x: 40, y: 50 });
    expect(state.zoom).toBeGreaterThan(MIN_ZOOM);
    expect(state.zoom).toBeLessThan(createCameraState(bounds).zoom);
    expect(state.targetX).toBeGreaterThan(40.5);
    expect(state.targetX).toBeLessThan(40.5 + state.zoom / 2);
    expect(state.targetZ).toBe(50.5);
  });

  it("keeps a base near a map corner inside the clamp", () => {
    const state = frameOnCell(bounds, { x: 14, y: 80 });
    const inset = edgeInset(state.zoom, 96);
    expect(state.targetX).toBeGreaterThanOrEqual(inset);
    expect(state.targetZ).toBeLessThanOrEqual(96 - inset);
  });
});

describe("shipped camera tuning", () => {
  it("pins the zoom range, start zoom and pan speed", () => {
    expect([MIN_ZOOM, MAX_ZOOM]).toEqual([14, 48]);
    expect(PAN_SPEED_PER_ZOOM).toBe(0.5);
    expect(frameOnCell(bounds, { x: 40, y: 50 }).zoom).toBe(22);
  });

  it("insets the target 0.3 of the zoom from each edge", () => {
    expect(edgeInset(20, 96)).toBeCloseTo(6);
    expect(edgeInset(48, 96)).toBeCloseTo(14.4);
  });

  it("shifts the start target 0.12 of the zoom right of the cell", () => {
    const state = frameOnCell(bounds, { x: 40, y: 50 });
    expect(state.targetX).toBeCloseTo(40.5 + 22 * 0.12);
  });
});
