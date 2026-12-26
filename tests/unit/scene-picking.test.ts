import { afterEach, describe, expect, it } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { createRtsCamera, type RtsCamera } from "../../src/render/camera";
import { rayGroundCell } from "../../src/render/picking";
import { cellAtScreen, projectToScreen } from "../../src/render/scenePicking";
import { cellsInRange, clampCell, rangeBetween } from "../../src/render/cellRange";

const MAP_W = 24;
const MAP_H = 14;
const MAP = { width: MAP_W, height: MAP_H };
const engines: NullEngine[] = [];

interface Fixture {
  engine: NullEngine;
  scene: Scene;
  rts: RtsCamera;
  cx: number;
  cy: number;
}

function fixture(mapW = MAP_W, mapH = MAP_H): Fixture {
  const engine = new NullEngine();
  engines.push(engine);
  const scene = new Scene(engine);
  const rts = createRtsCamera(scene, { width: mapW, height: mapH });
  return {
    engine,
    scene,
    rts,
    cx: engine.getRenderWidth() / 2,
    cy: engine.getRenderHeight() / 2,
  };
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

  it("follows the camera target", () => {
    const f = fixture();
    f.rts.camera.target.set(5.5, 0, 3.5);
    expect(cellAtScreen(f.scene, { sx: f.cx, sy: f.cy }, MAP)).toEqual({ x: 5, y: 3 });
  });

  it("matches rayGroundCell for the picking ray", () => {
    const f = fixture();
    f.rts.camera.target.set(9.3, 0, 6.1);
    const sx = f.cx + 37;
    const sy = f.cy - 21;
    f.rts.camera.getViewMatrix(true);
    const ray = f.scene.createPickingRay(sx, sy, null, f.rts.camera);
    const expected = rayGroundCell(ray.origin, ray.direction, MAP_W, MAP_H);
    expect(expected).not.toBeNull();
    expect(cellAtScreen(f.scene, { sx, sy }, MAP)).toEqual(expected);
  });

  it("uses the 3D convention: higher cell y is higher on screen", () => {
    const f = fixture();
    const above = cellAtScreen(f.scene, { sx: f.cx, sy: f.cy - 20 }, MAP);
    const below = cellAtScreen(f.scene, { sx: f.cx, sy: f.cy + 20 }, MAP);
    expect(above?.y).toBeGreaterThan(below?.y ?? Infinity);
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

describe("projectToScreen", () => {
  it("projects the camera target to the screen centre", () => {
    const f = fixture();
    const point = projectToScreen(f.scene, f.engine, 12, 7);
    expect(point?.sx).toBeCloseTo(f.cx, 3);
    expect(point?.sy).toBeCloseTo(f.cy, 3);
  });

  it("round-trips through cellAtScreen", () => {
    const f = fixture();
    const point = projectToScreen(f.scene, f.engine, 16.5, 4.25);
    expect(point).not.toBeNull();
    expect(cellAtScreen(f.scene, { sx: point?.sx ?? 0, sy: point?.sy ?? 0 }, MAP)).toEqual({
      x: 16,
      y: 4,
    });
  });

  it("places higher world z higher on screen and larger x further right", () => {
    const f = fixture();
    const centre = projectToScreen(f.scene, f.engine, 12, 7);
    const north = projectToScreen(f.scene, f.engine, 12, 9);
    const east = projectToScreen(f.scene, f.engine, 15, 7);
    expect(north?.sy).toBeLessThan(centre?.sy ?? -Infinity);
    expect(east?.sx).toBeGreaterThan(centre?.sx ?? Infinity);
  });

  it("returns null for points behind the camera", () => {
    const f = fixture();
    const { camera } = f.rts;
    camera.getViewMatrix(true);
    const behind = camera.position.add(camera.position.subtract(camera.target).scale(2));
    expect(projectToScreen(f.scene, f.engine, behind.x, behind.z)).toBeNull();
  });
});

describe("clampCell", () => {
  it("clamps each axis to the map", () => {
    expect(clampCell({ x: -3, y: 40 }, MAP_W, MAP_H)).toEqual({ x: 0, y: MAP_H - 1 });
    expect(clampCell({ x: 99, y: -1 }, MAP_W, MAP_H)).toEqual({ x: MAP_W - 1, y: 0 });
    expect(clampCell({ x: 5, y: 6 }, MAP_W, MAP_H)).toEqual({ x: 5, y: 6 });
  });
});

describe("rangeBetween and cellsInRange", () => {
  it("orders corners and clamps to the map", () => {
    const range = rangeBetween({ x: 30, y: 3 }, { x: -2, y: 9 }, MAP_W, MAP_H);
    expect(range).toEqual({ x0: 0, y0: 3, x1: MAP_W - 1, y1: 9 });
  });

  it("lists cells row by row, inclusive", () => {
    const cells = cellsInRange({ x0: 2, y0: 4, x1: 3, y1: 6 });
    expect(cells).toEqual([
      { x: 2, y: 4 },
      { x: 3, y: 4 },
      { x: 2, y: 5 },
      { x: 3, y: 5 },
      { x: 2, y: 6 },
      { x: 3, y: 6 },
    ]);
  });
});
