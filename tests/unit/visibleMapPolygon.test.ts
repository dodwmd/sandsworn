import { describe, expect, it } from "vitest";
import { visibleMapPolygon } from "../../src/render/visibleMapPolygon";
import { TILT, type CameraState } from "../../src/render/cameraMath";

const FOV = 0.8;
const ASPECT = 16 / 9;
const MAP = { width: 96, height: 96 };
const NDC: readonly (readonly [number, number])[] = [
  [-1, 1],
  [1, 1],
  [1, -1],
  [-1, -1],
];

interface P {
  x: number;
  y: number;
}

function hitOf(state: CameraState, ndc: readonly [number, number]): P {
  const pitch = Math.PI / 2 - TILT;
  const half = Math.tan(FOV / 2);
  const eyeY = state.zoom * Math.cos(TILT);
  const eyeBack = state.zoom * Math.sin(TILT);
  const dirY = -Math.sin(pitch) + ndc[1] * half * Math.cos(pitch);
  const dirBack = Math.cos(pitch) + ndc[1] * half * Math.sin(pitch);
  const t = -eyeY / dirY;
  const right = t * ndc[0] * half * ASPECT;
  const back = eyeBack - t * dirBack;
  const sin = Math.sin(state.rotation);
  const cos = Math.cos(state.rotation);
  return {
    x: state.targetX + right * cos + back * sin,
    y: state.targetZ - right * sin + back * cos,
  };
}

const screenCorners = (state: CameraState): P[] => NDC.map((ndc) => hitOf(state, ndc));

function insideConvex(point: P, poly: readonly P[]): boolean {
  const signs = poly.map((a, i) => {
    const b = poly[(i + 1) % poly.length];
    return Math.sign((b.x - a.x) * (point.y - a.y) - (b.y - a.y) * (point.x - a.x));
  });
  return signs.every((s) => s >= 0) || signs.every((s) => s <= 0);
}

function areaOf(poly: readonly P[]): number {
  let twice = 0;
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length];
    twice += a.x * b.y - b.x * a.y;
  });
  return Math.abs(twice) / 2;
}

function sampledVisibleArea(state: CameraState): number {
  const corners = screenCorners(state);
  const step = 0.25;
  let cells = 0;
  for (let x = step / 2; x < MAP.width; x += step) {
    for (let y = step / 2; y < MAP.height; y += step) {
      if (insideConvex({ x, y }, corners)) cells++;
    }
  }
  return cells * step * step;
}

const at = (targetX: number, targetZ: number, zoom: number, rotation = 0): CameraState => ({
  targetX,
  targetZ,
  zoom,
  rotation,
});

describe("visibleMapPolygon", () => {
  it("is the four screen corners when the whole view is on the map", () => {
    const state = at(48, 60, 14);
    const polygon = visibleMapPolygon(state, FOV, ASPECT, MAP);
    expect(polygon).toHaveLength(4);
    screenCorners(state).forEach((corner, i) => {
      expect(polygon[i].x).toBeCloseTo(corner.x, 6);
      expect(polygon[i].y).toBeCloseTo(corner.y, 6);
    });
  });

  it.each([
    ["top-right corner at the start zoom", at(85, 11, 22)],
    ["top-left corner at the top zoom", at(14.4, 14.4, 48)],
    ["bottom-left corner at the top zoom", at(14.4, 81.6, 48)],
    ["rotated a quarter turn", at(70, 30, 30, Math.PI / 2)],
    ["rotated an eighth turn at an edge", at(80, 20, 40, Math.PI / 4)],
    ["rotated a half turn", at(30, 70, 26, Math.PI)],
  ])("covers exactly the map area on screen: %s", (_name, state) => {
    const polygon = visibleMapPolygon(state, FOV, ASPECT, MAP);
    for (const p of polygon) {
      expect(p.x).toBeGreaterThanOrEqual(-1e-9);
      expect(p.x).toBeLessThanOrEqual(MAP.width + 1e-9);
      expect(p.y).toBeGreaterThanOrEqual(-1e-9);
      expect(p.y).toBeLessThanOrEqual(MAP.height + 1e-9);
    }
    const sampled = sampledVisibleArea(state);
    expect(Math.abs(areaOf(polygon) - sampled) / sampled).toBeLessThan(0.005);
  });

  it("crosses the map border where the far edges truly cross it", () => {
    const state = at(50, 30, 20);
    const [topLeft, topRight, bottomRight, bottomLeft] = screenCorners(state);
    const crossing = (from: P, to: P): number =>
      from.x + ((to.x - from.x) * (0 - from.y)) / (to.y - from.y);
    const expected = [crossing(topLeft, bottomLeft), crossing(topRight, bottomRight)];
    expect(Math.min(...expected)).toBeGreaterThan(0);
    expect(Math.max(...expected)).toBeLessThan(MAP.width);
    const polygon = visibleMapPolygon(state, FOV, ASPECT, MAP);
    const onBorder = polygon.filter((p) => Math.abs(p.y) < 1e-9).map((p) => p.x);
    expect(onBorder).toHaveLength(2);
    const sortedBorder = [...onBorder];
    sortedBorder.sort((a, b) => a - b);
    const sortedExpected = [...expected];
    sortedExpected.sort((a, b) => a - b);
    sortedExpected.forEach((x, i) => {
      expect(sortedBorder[i]).toBeCloseTo(x, 6);
    });
  });

  it("clips a non-square map by its own width and height", () => {
    const wide = { width: 128, height: 64 };
    const state = at(100, 50, 30);
    const polygon = visibleMapPolygon(state, FOV, ASPECT, wide);
    expect(Math.max(...polygon.map((p) => p.x))).toBeGreaterThan(MAP.width);
    expect(Math.max(...polygon.map((p) => p.y))).toBeLessThanOrEqual(64 + 1e-9);
    expect(Math.min(...polygon.map((p) => p.y))).toBeGreaterThanOrEqual(-1e-9);
    expect(Math.max(...polygon.map((p) => p.x))).toBeLessThanOrEqual(128 + 1e-9);
  });

  it("keeps the real shape of a clamped view: row 0 is not fully covered at the top right", () => {
    const polygon = visibleMapPolygon(at(85, 11, 22), FOV, ASPECT, MAP);
    const rowZero = polygon.filter((p) => Math.abs(p.y) < 1e-9).map((p) => p.x);
    expect(Math.min(...rowZero)).toBeGreaterThan(60);
  });
});
