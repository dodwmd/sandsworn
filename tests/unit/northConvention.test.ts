import { afterEach, describe, expect, it } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import type { Scene } from "@babylonjs/core/scene";
import { createRenderScene } from "../../src/render/renderScene";
import { createRtsCamera, dragPan, stepCamera, type RtsCamera } from "../../src/render/camera";
import { edgePanInput } from "../../src/render/cameraMath";
import { cellAtScreen, createProjector } from "../../src/render/scenePicking";
import { createFogLayer } from "../../src/render/fogLayer";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { worldToMinimap } from "../../src/ui/minimap";
import { stormAlert } from "../../src/ui/alerts";
import { schedule } from "./support/alertFixtures";

const MAP = { width: 64, height: 48 };
const MINIMAP = { width: 64, height: 48 };
const CENTRE = { x: 32, z: 24 };
const STEP = 6;
const VIEWPORT = { width: 800, height: 600 };
const engines: NullEngine[] = [];

interface View {
  engine: NullEngine;
  scene: Scene;
  rts: RtsCamera;
}

function view(): View {
  const engine = new NullEngine();
  engines.push(engine);
  const scene = createRenderScene(engine);
  return { engine, scene, rts: createRtsCamera(scene, MAP) };
}

function screenOf(v: View, x: number, z: number): { sx: number; sy: number } {
  const point = createProjector(v.scene, v.engine)({ x, z });
  if (!point) throw new Error("expected a projected point");
  return point;
}

afterEach(() => {
  while (engines.length > 0) engines.pop()?.dispose();
});

describe("north is the top of the screen", () => {
  it("3D: lower cell row is higher on screen, higher column is further right", () => {
    const v = view();
    const centre = screenOf(v, CENTRE.x, CENTRE.z);
    expect(screenOf(v, CENTRE.x, CENTRE.z - STEP).sy).toBeLessThan(centre.sy);
    expect(screenOf(v, CENTRE.x + STEP, CENTRE.z).sx).toBeGreaterThan(centre.sx);
  });

  it("minimap: lower cell row is higher, higher column is further right", () => {
    const north = worldToMinimap({ x: 10, y: 5 }, MAP, MINIMAP);
    const south = worldToMinimap({ x: 10, y: 40 }, MAP, MINIMAP);
    const east = worldToMinimap({ x: 50, y: 5 }, MAP, MINIMAP);
    expect(north.y).toBeLessThan(south.y);
    expect(east.x).toBeGreaterThan(north.x);
  });

  it("a storm announced from N heads down-screen in both views", () => {
    const heading = { x: 0, y: 1 };
    const alert = stormAlert(schedule({ unitDirection: heading }), 800);
    expect(alert?.phase === "warning" ? alert.from : undefined).toBe("N");
    const v = view();
    const before = screenOf(v, CENTRE.x, CENTRE.z);
    const after = screenOf(v, CENTRE.x + heading.x * STEP, CENTRE.z + heading.y * STEP);
    expect(after.sy).toBeGreaterThan(before.sy);
    const from = worldToMinimap({ x: 20, y: 20 }, MAP, MINIMAP);
    const to = worldToMinimap({ x: 20 + heading.x * STEP, y: 20 + heading.y * STEP }, MAP, MINIMAP);
    expect(to.y).toBeGreaterThan(from.y);
  });

  it("picking: a click above screen centre hits a lower cell row", () => {
    const v = view();
    const centre = screenOf(v, CENTRE.x, CENTRE.z);
    const above = cellAtScreen(v.scene, { sx: centre.sx, sy: centre.sy - 20 }, MAP);
    const right = cellAtScreen(v.scene, { sx: centre.sx + 20, sy: centre.sy }, MAP);
    expect(above?.y).toBeLessThan(CENTRE.z);
    expect(right?.x).toBeGreaterThan(CENTRE.x);
  });

  it("picking round-trips a projected cell centre", () => {
    const v = view();
    const point = screenOf(v, 40.5, 10.5);
    expect(cellAtScreen(v.scene, point, MAP)).toEqual({ x: 40, y: 10 });
  });
});

describe("fog overlay orientation", () => {
  it("texture row 0 lies on the north edge and column 0 on the west edge", () => {
    const v = view();
    createFogLayer(v.scene, MAP);
    const mesh = v.scene.getMeshByName("fog");
    const positions = Array.from(mesh?.getVerticesData(VertexBuffer.PositionKind) ?? []);
    const uvs = Array.from(mesh?.getVerticesData(VertexBuffer.UVKind) ?? []);
    for (let i = 0; i < uvs.length / 2; i++) {
      expect(positions[i * 3] / MAP.width).toBe(uvs[i * 2]);
      expect(positions[i * 3 + 2] / MAP.height).toBe(uvs[i * 2 + 1]);
    }
  });
});

describe("pan directions", () => {
  const pan = (code: string): { dx: number; dz: number } => {
    const v = view();
    stepCamera(v.rts, new Set([code]), 0.1);
    return { dx: v.rts.state.targetX - CENTRE.x, dz: v.rts.state.targetZ - CENTRE.z };
  };

  it("W moves toward north (row 0), S south, D east, A west", () => {
    expect(pan("KeyW").dz).toBeLessThan(0);
    expect(pan("KeyS").dz).toBeGreaterThan(0);
    expect(pan("KeyD").dx).toBeGreaterThan(0);
    expect(pan("KeyA").dx).toBeLessThan(0);
  });

  it("D pans to the screen right after a quarter turn", () => {
    const v = view();
    stepCamera(v.rts, new Set(["KeyE"]), 1);
    v.rts.camera.getViewMatrix(true);
    const target = v.rts.state;
    const before = screenOf(v, target.targetX, target.targetZ);
    stepCamera(v.rts, new Set(["KeyD"]), 0.1);
    v.rts.camera.getViewMatrix(true);
    expect(screenOf(v, target.targetX, target.targetZ).sx).toBeLessThan(before.sx);
  });

  it("W moves the old target down the screen", () => {
    const v = view();
    const before = screenOf(v, CENTRE.x, CENTRE.z);
    stepCamera(v.rts, new Set(["KeyW"]), 0.1);
    v.rts.camera.getViewMatrix(true);
    const after = screenOf(v, CENTRE.x, CENTRE.z);
    expect(after.sy).toBeGreaterThan(before.sy);
  });

  it("the top screen edge pans toward north and the right edge toward east", () => {
    const v = view();
    stepCamera(v.rts, new Set(), 0.1, edgePanInput({ x: 400, y: 0 }, VIEWPORT));
    expect(v.rts.state.targetZ).toBeLessThan(CENTRE.z);
    const w = view();
    stepCamera(w.rts, new Set(), 0.1, edgePanInput({ x: 800, y: 300 }, VIEWPORT));
    expect(w.rts.state.targetX).toBeGreaterThan(CENTRE.x);
  });

  it("dragging the ground down the screen moves the camera toward north", () => {
    const v = view();
    dragPan(v.rts, 0, 50);
    expect(v.rts.state.targetZ).toBeLessThan(CENTRE.z);
  });
});
