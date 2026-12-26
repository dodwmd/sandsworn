import { afterEach, describe, expect, it, vi } from "vitest";
import { NullEngine, NullEngineOptions } from "@babylonjs/core/Engines/nullEngine";
import type { Scene } from "@babylonjs/core/scene";
import { createRenderScene } from "../../src/render/renderScene";
import { Viewport } from "@babylonjs/core/Maths/math.viewport";
import { createRtsCamera, type RtsCamera } from "../../src/render/camera";
import { rayGroundCell } from "../../src/render/picking";
import { cellAtScreen, createProjector } from "../../src/render/scenePicking";

const MAP_W = 24;
const MAP_H = 14;
const MAP = { width: MAP_W, height: MAP_H };
const BUFFER_W = 1024;
const BUFFER_H = 512;
const engines: NullEngine[] = [];

interface Fixture {
  engine: NullEngine;
  scene: Scene;
  rts: RtsCamera;
  cx: number;
  cy: number;
}

interface FixtureOptions {
  scaling?: number;
  viewport?: Viewport;
}

function bufferOptions(): NullEngineOptions {
  const options = new NullEngineOptions();
  options.renderWidth = BUFFER_W;
  options.renderHeight = BUFFER_H;
  return options;
}

function fixture(options: FixtureOptions = {}): Fixture {
  const scaling = options.scaling ?? 1;
  const engine = new NullEngine(bufferOptions());
  vi.spyOn(engine, "getHardwareScalingLevel").mockReturnValue(scaling);
  engines.push(engine);
  const scene = createRenderScene(engine);
  const rts = createRtsCamera(scene, MAP);
  const viewport = options.viewport ?? new Viewport(0, 0, 1, 1);
  rts.camera.viewport = viewport;
  return {
    engine,
    scene,
    rts,
    cx: (viewport.x + viewport.width / 2) * BUFFER_W * scaling,
    cy: (1 - viewport.y - viewport.height / 2) * BUFFER_H * scaling,
  };
}

function project(f: Fixture, x: number, z: number): { sx: number; sy: number } {
  const point = createProjector(f.scene, f.engine)({ x, z });
  if (!point) throw new Error("expected a projected point");
  return point;
}

afterEach(() => {
  while (engines.length > 0) engines.pop()?.dispose();
});

describe("cellAtScreen", () => {
  it("returns the camera target cell at the screen centre", () => {
    const f = fixture();
    f.rts.camera.target.set(12.5, 0, 7.5);
    expect(cellAtScreen(f.scene, { sx: f.cx, sy: f.cy }, MAP)).toEqual({ x: 12, y: 7 });
  });

  it("follows the camera target without any manual matrix refresh", () => {
    const f = fixture();
    f.rts.camera.target.set(12.5, 0, 7.5);
    expect(cellAtScreen(f.scene, { sx: f.cx, sy: f.cy }, MAP)).toEqual({ x: 12, y: 7 });
    f.rts.camera.target.set(5.5, 0, 3.5);
    expect(cellAtScreen(f.scene, { sx: f.cx, sy: f.cy }, MAP)).toEqual({ x: 5, y: 3 });
  });

  it("matches rayGroundCell for the picking ray", () => {
    const f = fixture();
    f.rts.camera.target.set(9.3, 0, 6.1);
    const sx = f.cx + 37;
    const sy = f.cy - 21;
    const ray = f.scene.createPickingRay(sx, sy, null, f.rts.camera);
    const expected = rayGroundCell(ray.origin, ray.direction, MAP_W, MAP_H);
    expect(expected).not.toBeNull();
    expect(cellAtScreen(f.scene, { sx, sy }, MAP)).toEqual(expected);
  });

  it("uses the north-up convention: lower cell y is higher on screen", () => {
    const f = fixture();
    const above = cellAtScreen(f.scene, { sx: f.cx, sy: f.cy - 20 }, MAP);
    const below = cellAtScreen(f.scene, { sx: f.cx, sy: f.cy + 20 }, MAP);
    expect(above?.y).toBeLessThan(below?.y ?? -Infinity);
  });

  it("returns null when the ray points at the sky", () => {
    const f = fixture();
    expect(cellAtScreen(f.scene, { sx: f.cx, sy: -100000 }, MAP)).toBeNull();
  });

  it("returns null when the ground hit is off the map", () => {
    const f = fixture();
    f.rts.camera.target.set(MAP_W + 30, 0, MAP_H + 30);
    expect(cellAtScreen(f.scene, { sx: f.cx, sy: f.cy }, MAP)).toBeNull();
  });
});

describe("createProjector", () => {
  it("projects the camera target to the screen centre", () => {
    const f = fixture();
    const point = project(f, 12, 7);
    expect(point.sx).toBeCloseTo(f.cx, 3);
    expect(point.sy).toBeCloseTo(f.cy, 3);
  });

  it("places lower world z higher on screen and larger x further right", () => {
    const f = fixture();
    const centre = project(f, 12, 7);
    expect(project(f, 12, 5).sy).toBeLessThan(centre.sy);
    expect(project(f, 15, 7).sx).toBeGreaterThan(centre.sx);
  });

  it("returns null for points behind the camera", () => {
    const f = fixture();
    const { camera } = f.rts;
    const projector = createProjector(f.scene, f.engine);
    const behind = camera.position.add(camera.position.subtract(camera.target).scale(2));
    expect(projector({ x: behind.x, z: behind.z })).toBeNull();
  });

  it("returns null for non-finite coordinates", () => {
    const f = fixture();
    const projector = createProjector(f.scene, f.engine);
    expect(projector({ x: NaN, z: 7 })).toBeNull();
    expect(projector({ x: 12, z: Infinity })).toBeNull();
    expect(projector({ x: -Infinity, z: 7 })).toBeNull();
  });

  it("returns null for every point when the scene has no active camera", () => {
    const f = fixture();
    f.scene.activeCamera = null;
    expect(createProjector(f.scene, f.engine)({ x: 12, z: 7 })).toBeNull();
  });

  it("returns an independent point on every call", () => {
    const f = fixture();
    const projector = createProjector(f.scene, f.engine);
    const first = projector({ x: 12, z: 7 });
    const second = projector({ x: 15, z: 9 });
    expect(first).not.toBe(second);
    expect(first).toEqual(projector({ x: 12, z: 7 }));
  });

  it("is fixed at creation: a new projector sees the moved camera", () => {
    const f = fixture();
    const before = createProjector(f.scene, f.engine);
    const old = before({ x: 12, z: 7 });
    f.rts.camera.target.set(5.5, 0, 3.5);
    expect(before({ x: 12, z: 7 })).toEqual(old);
    expect(createProjector(f.scene, f.engine)({ x: 12, z: 7 })).not.toEqual(old);
  });
});

describe("projector round trip through cellAtScreen", () => {
  const cases: [string, FixtureOptions][] = [
    ["full viewport, scaling 1", {}],
    ["hardware scaling 0.5", { scaling: 0.5 }],
    ["hardware scaling 2", { scaling: 2 }],
    ["bottom-half viewport", { viewport: new Viewport(0, 0, 1, 0.5) }],
    ["centred top-half viewport", { viewport: new Viewport(0.25, 0.5, 0.5, 0.5) }],
    ["scaling 0.5 with viewport", { scaling: 0.5, viewport: new Viewport(0.25, 0.5, 0.5, 0.5) }],
  ];

  it.each(cases)("%s", (_name, options) => {
    const f = fixture(options);
    const point = project(f, 16.5, 4.25);
    expect(cellAtScreen(f.scene, point, MAP)).toEqual({ x: 16, y: 4 });
  });

  it.each(cases)("centre of %s is the camera target", (_name, options) => {
    const f = fixture(options);
    const point = project(f, 12, 7);
    expect(point.sx).toBeCloseTo(f.cx, 3);
    expect(point.sy).toBeCloseTo(f.cy, 3);
  });

  it("reports CSS pixels, scaled against render-buffer pixels", () => {
    const full = project(fixture(), 16.5, 4.25);
    const half = project(fixture({ scaling: 0.5 }), 16.5, 4.25);
    expect(half.sx).toBeCloseTo(full.sx * 0.5, 3);
    expect(half.sy).toBeCloseTo(full.sy * 0.5, 3);
  });
});
