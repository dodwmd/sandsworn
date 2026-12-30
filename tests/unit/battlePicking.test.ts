// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NullEngine, NullEngineOptions } from "@babylonjs/core/Engines/nullEngine";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import {
  groundTargetAt,
  ownStructureIdAt,
  selectedUnitById,
  structureTargetAt,
  targetNear,
  unitScreenPoints,
  type PickingView,
} from "../../src/game/battlePicking";
import { createShapeResolver } from "../../src/game/shapeResolver";
import { createUnitDefLookup } from "../../src/game/unitDefLookup";
import { createRtsCamera } from "../../src/render/camera";
import { createRenderScene } from "../../src/render/renderScene";
import type { Ray } from "../../src/render/boxRay";
import { boundingBox, meshSpec } from "../../src/render/meshes";
import { createProjector } from "../../src/render/scenePicking";
import { EntityKind } from "../../src/sim/defs";
import { defIndexOf } from "./support/defIndex";
import { snapshotOfRows, type Row } from "./support/snapshotFixtures";

const data = loadGameData(rawGameContent);
const TANK = defIndexOf(data, "medium-tank");
const HARVESTER = defIndexOf(data, "harvester");
const FACTORY = defIndexOf(data, "factory");
const MAP = { width: 40, height: 30 };
const OWN = 0;
const ENEMY = 1;
const NEUTRAL_WIRE = 255;

let engine: NullEngine;
let view: (rows: readonly Row[]) => PickingView;

beforeEach(() => {
  const options = new NullEngineOptions();
  options.renderWidth = 800;
  options.renderHeight = 600;
  engine = new NullEngine(options);
  const scene = createRenderScene(engine);
  createRtsCamera(scene, MAP).camera.target.set(20.5, 0, 15.5);
  const project = createProjector(scene, engine);
  view = (rows) => ({
    snapshot: snapshotOfRows(1, rows),
    project,
    shapeOf: createShapeResolver(data),
    unitDefOf: createUnitDefLookup(data),
    isRefinery: () => false,
  });
});

afterEach(() => {
  engine.dispose();
});

const unit = (id: number, owner: number, def = TANK): Row => ({
  id,
  x: 20.5,
  y: 15.5,
  owner,
  def,
  kind: EntityKind.unit,
});

describe("unitScreenPoints", () => {
  it("lists units with projected pixels and owners and skips structures", () => {
    const points = unitScreenPoints(
      view([
        unit(4, OWN),
        { id: 5, x: 10, y: 10, owner: OWN, def: FACTORY, kind: EntityKind.structure },
        { ...unit(6, NEUTRAL_WIRE), x: 26.5 },
      ]),
    );
    expect(points.map((p) => [p.id, p.owner])).toEqual([
      [4, OWN],
      [6, -1],
    ]);
    expect(points[0].sx).toBeCloseTo(400, 0);
    expect(points[1].sx).toBeGreaterThan(points[0].sx);
  });

  it("drops units that project off screen", () => {
    expect(unitScreenPoints(view([{ ...unit(4, OWN), x: 20.5, y: 400 }]))).toEqual([]);
  });
});

describe("selectedUnitById", () => {
  it("builds order traits from the unit def", () => {
    const rows = [unit(4, OWN), unit(9, ENEMY, HARVESTER)];
    expect(selectedUnitById(view(rows), 4)).toEqual({
      id: 4,
      owner: OWN,
      armed: true,
      lifts: false,
      harvests: false,
    });
    expect(selectedUnitById(view(rows), 9)).toMatchObject({ owner: ENEMY, harvests: true });
  });

  it("returns nothing for a missing id or a structure", () => {
    const rows = [{ id: 5, x: 3, y: 3, def: FACTORY, kind: EntityKind.structure }];
    expect(selectedUnitById(view(rows), 5)).toBeUndefined();
    expect(selectedUnitById(view(rows), 77)).toBeUndefined();
  });
});

describe("targetNear", () => {
  it("returns the entity under the pixel with its owner and class", () => {
    const enemy = { ...unit(9, ENEMY, HARVESTER), x: 26.5 };
    const rows = [unit(4, OWN), enemy];
    const [at] = unitScreenPoints(view([enemy]));
    const target = targetNear(view(rows), { sx: at.sx + 3, sy: at.sy - 2 });
    expect(target).toMatchObject({ kind: "entity", id: 9, owner: ENEMY, unitClass: "harvester" });
  });

  it("returns nothing when no entity is within the tolerance", () => {
    expect(targetNear(view([unit(4, OWN)]), { sx: 100, sy: 100 })).toBeUndefined();
  });

  it("ignores structures: they are targeted by footprint cell instead", () => {
    const row: Row = {
      id: 5,
      x: 20,
      y: 15,
      owner: ENEMY,
      def: FACTORY,
      kind: EntityKind.structure,
    };
    expect(targetNear(view([row]), { sx: 400, sy: 300 })).toBeUndefined();
  });
});

describe("structureTargetAt", () => {
  const footprint = createShapeResolver(data)(FACTORY, EntityKind.structure).footprint;
  const row: Row = { id: 5, x: 20, y: 15, owner: ENEMY, def: FACTORY, kind: EntityKind.structure };
  const width = footprint?.w ?? 0;
  const height = footprint?.h ?? 0;

  it("targets the structure from every corner cell of its footprint", () => {
    const corners = [
      { x: 20, y: 15 },
      { x: 20 + width - 1, y: 15 },
      { x: 20, y: 15 + height - 1 },
      { x: 20 + width - 1, y: 15 + height - 1 },
    ];
    for (const cell of corners) {
      expect(structureTargetAt(view([row]), cell)).toMatchObject({
        kind: "entity",
        id: 5,
        owner: ENEMY,
      });
    }
  });

  it("returns nothing one cell outside the footprint on each side", () => {
    const outside = [
      { x: 19, y: 15 },
      { x: 20 + width, y: 15 },
      { x: 20, y: 14 },
      { x: 20, y: 15 + height },
    ];
    for (const cell of outside) expect(structureTargetAt(view([row]), cell)).toBeUndefined();
  });

  it("keeps the clicked cell as the order cell and skips units", () => {
    const target = structureTargetAt(view([unit(4, OWN), row]), { x: 21, y: 16 });
    expect(target).toMatchObject({ id: 5, x: 21, y: 16, unitClass: undefined });
    const shifted = { ...row, x: 20.6 };
    expect(structureTargetAt(view([shifted]), { x: 20, y: 15 })).toMatchObject({ id: 5 });
    expect(structureTargetAt(view([unit(4, OWN)]), { x: 20, y: 15 })).toBeUndefined();
  });
});

describe("ownStructureIdAt", () => {
  const own: Row = { id: 5, x: 20, y: 15, owner: OWN, def: FACTORY, kind: EntityKind.structure };
  const factory = data.structures.get("factory");
  if (!factory?.mesh) throw new Error("shipped data lacks the factory");
  const bodyHeight = boundingBox(meshSpec(factory.mesh, factory.footprint).positions).max[1];
  const rayThrough = (x: number, y: number, z: number, lean = 0): Ray => ({
    origin: { x: x - lean * 8, y: y + 8, z },
    direction: { x: lean, y: -1, z: 0 },
  });

  it("names the own structure a ray through its ground cells hits", () => {
    expect(ownStructureIdAt(view([own]), rayThrough(21.5, 0, 16), OWN)).toBe(5);
  });

  it("names it from a ray that only crosses its drawn body, beside the ground footprint", () => {
    const edge = own.x + factory.footprint.w - 0.2;
    const roof = rayThrough(edge, bodyHeight * 0.9, 16, 1);
    const groundX = edge + bodyHeight * 0.9;
    expect(groundX).toBeGreaterThan(own.x + factory.footprint.w);
    expect(ownStructureIdAt(view([own]), roof, OWN)).toBe(5);
  });

  it("uses the footprint's depth, not its width, along the ground z axis", () => {
    expect(factory.footprint.w).toBeGreaterThan(factory.footprint.h);
    const past = own.y + factory.footprint.h + 0.5;
    expect(ownStructureIdAt(view([own]), rayThrough(21.5, 0, past), OWN)).toBeUndefined();
  });

  it("is blocked by an enemy structure drawn in front of it", () => {
    const front: Row = { ...own, id: 6, x: 14, owner: ENEMY };
    const ray: Ray = { origin: { x: 8, y: 0.2, z: 16 }, direction: { x: 1, y: 0, z: 0 } };
    expect(ownStructureIdAt(view([own, front]), ray, OWN)).toBeUndefined();
    expect(ownStructureIdAt(view([own]), ray, OWN)).toBe(5);
  });

  it("ignores an enemy structure, a unit and bare ground", () => {
    const enemy = view([{ ...own, owner: ENEMY }]);
    expect(ownStructureIdAt(enemy, rayThrough(21.5, 0, 16), OWN)).toBeUndefined();
    const lone = view([unit(4, OWN)]);
    expect(ownStructureIdAt(lone, rayThrough(20.5, 0, 15.5), OWN)).toBeUndefined();
    expect(ownStructureIdAt(view([own]), rayThrough(5, 0, 5), OWN)).toBeUndefined();
  });
});

describe("groundTargetAt", () => {
  const level = { width: 4, height: 3, terrain: new Uint8Array(12), slab: new Uint8Array(12) };

  it("returns a ground target for sand", () => {
    expect(groundTargetAt(level, { x: 1, y: 2 })).toEqual({ kind: "ground", x: 1, y: 2 });
  });

  it("returns a glint target where the terrain is glint", () => {
    level.terrain[2 * 4 + 1] = 2;
    expect(groundTargetAt(level, { x: 1, y: 2 })).toEqual({ kind: "glint", x: 1, y: 2 });
    expect(groundTargetAt(level, { x: 2, y: 1 })).toEqual({ kind: "ground", x: 2, y: 1 });
  });
});
