// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NullEngine, NullEngineOptions } from "@babylonjs/core/Engines/nullEngine";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import {
  groundTargetAt,
  selectedUnitById,
  targetNear,
  unitScreenPoints,
  type PickingView,
} from "../../src/game/battlePicking";
import { createShapeResolver } from "../../src/game/shapeResolver";
import { createUnitDefLookup } from "../../src/game/unitDefLookup";
import { createRtsCamera } from "../../src/render/camera";
import { createRenderScene } from "../../src/render/renderScene";
import { createProjector } from "../../src/render/scenePicking";
import { defsInIndexOrder, EntityKind } from "../../src/sim/defs";
import { snapshotOfRows, type Row } from "./support/snapshotFixtures";

const data = loadGameData(rawGameContent);
const ordered = defsInIndexOrder(data.structures, data.units);
const indexOf = (id: string): number => ordered.findIndex((entry) => entry.def.id === id);
const TANK = indexOf("medium-tank");
const HARVESTER = indexOf("harvester");
const FACTORY = ordered.findIndex((entry) => entry.kind === "structure");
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

  it("targets a structure at the centre of its footprint", () => {
    const row: Row = {
      id: 5,
      x: 20,
      y: 15,
      owner: ENEMY,
      def: FACTORY,
      kind: EntityKind.structure,
    };
    const footprint = createShapeResolver(data)(FACTORY, EntityKind.structure).footprint;
    const centre = view([row]).project({
      x: 20 + (footprint?.w ?? 0) / 2,
      z: 15 + (footprint?.h ?? 0) / 2,
    });
    const target = targetNear(view([row]), { sx: centre?.sx ?? 0, sy: centre?.sy ?? 0 });
    expect(target).toMatchObject({ kind: "entity", id: 5, owner: ENEMY });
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
