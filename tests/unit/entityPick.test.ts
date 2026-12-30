// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NullEngine, NullEngineOptions } from "@babylonjs/core/Engines/nullEngine";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Scene } from "@babylonjs/core/scene";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import type { PickingView } from "../../src/game/battlePicking";
import { clickTargetOf, entityRowAt, isStructureRow } from "../../src/game/entityPick";
import { createShapeResolver } from "../../src/game/shapeResolver";
import { createUnitDefLookup } from "../../src/game/unitDefLookup";
import type { Ray } from "../../src/render/boxRay";
import { createRtsCamera } from "../../src/render/camera";
import { createRenderScene } from "../../src/render/renderScene";
import { rayAtScreen, createProjector } from "../../src/render/scenePicking";
import { EntityKind } from "../../src/sim/defs";
import { defIndexOf } from "./support/defIndex";
import { snapshotOfRows, type Row } from "./support/snapshotFixtures";

const data = loadGameData(rawGameContent);
const TANK = defIndexOf(data, "medium-tank");
const INFANTRY = defIndexOf(data, "infantry");
const FACTORY = defIndexOf(data, "factory");
const REFINERY = defIndexOf(data, "refinery");
const POWER = defIndexOf(data, "power");
const MAP = { width: 40, height: 30 };
const OWN = 0;
const ENEMY = 1;
const OFF_SCREEN = { sx: -500, sy: -500 };
const NEAR_MISS_PX = 12;

let engine: NullEngine;
let scene: Scene;
let view: (rows: readonly Row[], refinery?: number) => PickingView;

beforeEach(() => {
  const options = new NullEngineOptions();
  options.renderWidth = 800;
  options.renderHeight = 600;
  engine = new NullEngine(options);
  scene = createRenderScene(engine);
  createRtsCamera(scene, MAP).camera.target.set(20.5, 0, 15.5);
  const project = createProjector(scene, engine);
  view = (rows, refinery = -1) => ({
    snapshot: snapshotOfRows(1, rows),
    project,
    shapeOf: createShapeResolver(data),
    unitDefOf: createUnitDefLookup(data),
    isRefinery: (def) => def === refinery,
  });
});

afterEach(() => {
  engine.dispose();
});

interface Make {
  readonly def?: number;
  readonly owner?: number;
}

const structure = (id: number, x: number, y: number, make: Make = {}): Row => ({
  id,
  x,
  y,
  owner: make.owner ?? OWN,
  def: make.def ?? FACTORY,
  kind: EntityKind.structure,
});
const unit = (id: number, x: number, y: number, make: Make = {}): Row => ({
  id,
  x,
  y,
  owner: make.owner ?? OWN,
  def: make.def ?? TANK,
  kind: EntityKind.unit,
});

const alongX = (x: number, height: number, z: number): Ray => ({
  origin: { x, y: height, z },
  direction: { x: 1, y: 0, z: 0 },
});

const rowId = (v: PickingView, row: number | undefined): number | undefined =>
  row === undefined ? undefined : v.snapshot.entities.id[row];

function pixelAt(x: number, height: number, z: number): { sx: number; sy: number } {
  const camera = scene.activeCamera;
  if (!camera) throw new Error("no camera");
  const port = camera.viewport.toGlobal(engine.getRenderWidth(), engine.getRenderHeight());
  const at = Vector3.Project(
    new Vector3(x, height, z),
    Matrix.IdentityReadOnly,
    camera.getViewMatrix().multiply(camera.getProjectionMatrix()),
    port,
  );
  return { sx: at.x, sy: at.y };
}

function pickedId(rows: readonly Row[], pixel: { sx: number; sy: number }): number | undefined {
  const v = view(rows);
  return rowId(v, entityRowAt(v, rayAtScreen(scene, pixel), pixel));
}

describe("entityRowAt on structures", () => {
  const footprint = createShapeResolver(data)(FACTORY, EntityKind.structure).footprint;
  const width = footprint?.w ?? 0;
  const depth = footprint?.h ?? 0;
  const own = structure(5, 20, 15);

  it("names a structure from every corner of its ground footprint", () => {
    const margin = 0.1;
    const corners: [number, number][] = [
      [20 + margin, 15 + margin],
      [20 + width - margin, 15 + margin],
      [20 + margin, 15 + depth - margin],
      [20 + width - margin, 15 + depth - margin],
    ];
    for (const [x, z] of corners) expect(pickedId([own], pixelAt(x, 0, z))).toBe(5);
  });

  it("names it from its roof, which the ground behind it hides", () => {
    expect(pickedId([own], pixelAt(20 + width * 0.15, 1.15, 15 + depth * 0.5))).toBe(5);
  });

  it("names nothing one cell outside the footprint on each side", () => {
    const outside: [number, number][] = [
      [19 - 0.5, 15.5],
      [20 + width + 0.5, 15.5],
      [20.5, 14 - 0.5],
      [20.5, 15 + depth + 0.5],
    ];
    for (const [x, z] of outside) expect(pickedId([own], pixelAt(x, 0, z))).toBeUndefined();
  });

  it("stops at the drawn roof: above a low plant there is nothing to name", () => {
    const plant = structure(7, 20, 15, { def: POWER });
    const centre = { x: 20 + 1, z: 15 + 1 };
    expect(pickedId([plant], pixelAt(centre.x, 0.4, centre.z))).toBe(7);
    expect(pickedId([plant], pixelAt(centre.x, 1.2, centre.z + 0.1))).toBeUndefined();
  });

  it("is blocked by a structure drawn in front of it", () => {
    const front = structure(6, 14, 15, { owner: ENEMY });
    const ray = alongX(8, 0.2, 16);
    const v = view([own, front]);
    expect(rowId(v, entityRowAt(v, ray, OFF_SCREEN))).toBe(6);
    expect(rowId(view([own]), entityRowAt(view([own]), ray, OFF_SCREEN))).toBe(5);
    const reversed = view([front, own]);
    expect(rowId(reversed, entityRowAt(reversed, ray, OFF_SCREEN))).toBe(6);
  });
});

describe("entityRowAt on units", () => {
  it("names a unit standing in front of a taller structure behind it", () => {
    const behind = structure(5, 20, 15);
    const front = unit(4, 12, 16.5);
    for (const rows of [
      [behind, front],
      [front, behind],
    ]) {
      const v = view(rows);
      expect(rowId(v, entityRowAt(v, alongX(8, 0.3, 16.5), OFF_SCREEN))).toBe(4);
    }
  });

  it("names the structure when the unit stands behind it", () => {
    const front = structure(5, 12, 15);
    const behind = unit(4, 20, 16.5);
    const v = view([behind, front]);
    expect(rowId(v, entityRowAt(v, alongX(8, 0.3, 16.5), OFF_SCREEN))).toBe(5);
  });

  it("names the first listed of two entities drawn at the same distance", () => {
    const first = unit(4, 12, 16);
    const second = unit(9, 12, 16);
    const ray = alongX(8, 0.3, 16);
    const forward = view([first, second]);
    expect(rowId(forward, entityRowAt(forward, ray, OFF_SCREEN))).toBe(4);
    const backward = view([second, first]);
    expect(rowId(backward, entityRowAt(backward, ray, OFF_SCREEN))).toBe(9);
  });

  it("picks the nearer of two units whichever is listed first", () => {
    const near = unit(4, 12, 16);
    const far = unit(9, 18, 16);
    for (const rows of [
      [near, far],
      [far, near],
    ]) {
      const v = view(rows);
      expect(rowId(v, entityRowAt(v, alongX(8, 0.3, 16), OFF_SCREEN))).toBe(4);
    }
  });

  it("uses the drawn parts, so a sideways gap between a vehicle's parts is not a hit", () => {
    const v = view([unit(4, 20.5, 15.5)]);
    const over = { origin: { x: 20.5, y: 5, z: 15.5 }, direction: { x: 0, y: -1, z: 0 } };
    expect(rowId(v, entityRowAt(v, over, OFF_SCREEN))).toBe(4);
    const wide = { origin: { x: 21.4, y: 5, z: 15.5 }, direction: { x: 0, y: -1, z: 0 } };
    expect(entityRowAt(v, wide, OFF_SCREEN)).toBeUndefined();
  });

  it("falls back to a unit within 12 px of the pixel when no drawn part is hit", () => {
    const rows = [unit(4, 20.5, 15.5, { def: INFANTRY })];
    const at = pixelAt(20.5, 0.4, 15.5);
    const miss = { origin: { x: 0, y: 9, z: 0 }, direction: { x: 0, y: -1, z: 0 } };
    const v = view(rows);
    expect(rowId(v, entityRowAt(v, miss, { sx: at.sx + 3, sy: at.sy + NEAR_MISS_PX - 3 }))).toBe(4);
    expect(entityRowAt(v, miss, { sx: at.sx, sy: at.sy + NEAR_MISS_PX + 8 })).toBeUndefined();
  });

  it("prefers a drawn hit over a unit that is only near", () => {
    const rows = [unit(4, 20.5, 15.5, { def: INFANTRY }), structure(5, 22, 15)];
    const v = view(rows);
    const nearUnit = pixelAt(20.5, 0.4, 15.5);
    const ray = alongX(9, 0.3, 16);
    expect(rowId(v, entityRowAt(v, ray, nearUnit))).toBe(5);
  });
});

describe("clickTargetOf", () => {
  it("describes a unit with its owner, class and own tile", () => {
    const v = view([unit(4, 20.7, 15.2, { owner: ENEMY })]);
    expect(clickTargetOf(v, 0, { x: 3, y: 3 })).toMatchObject({
      kind: "entity",
      id: 4,
      owner: ENEMY,
      unitClass: data.units.get("medium-tank")?.class,
      refinery: false,
      x: 20,
      y: 15,
    });
    expect(isStructureRow(v, 0)).toBe(false);
  });

  it("describes a structure with the clicked cell and its refinery flag", () => {
    const rows = [structure(5, 20, 15, { def: REFINERY, owner: ENEMY })];
    const v = view(rows, REFINERY);
    expect(clickTargetOf(v, 0, { x: 21, y: 16 })).toMatchObject({
      id: 5,
      owner: ENEMY,
      unitClass: undefined,
      refinery: true,
      x: 21,
      y: 16,
    });
    expect(clickTargetOf(v, 0, null)).toMatchObject({ x: 20, y: 15 });
    expect(clickTargetOf(view(rows), 0, null)).toMatchObject({ refinery: false });
    expect(isStructureRow(v, 0)).toBe(true);
  });
});
