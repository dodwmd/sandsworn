// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NullEngine, NullEngineOptions } from "@babylonjs/core/Engines/nullEngine";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import {
  groupCentre,
  ownUnitIds,
  sameTypeOnScreen,
  type Viewport,
  unitScreenPoints,
  unitCell,
  type PickingView,
} from "../../src/game/battlePicking";
import { createShapeResolver } from "../../src/game/shapeResolver";
import { createUnitDefLookup } from "../../src/game/unitDefLookup";
import { createRtsCamera } from "../../src/render/camera";
import { createRenderScene } from "../../src/render/renderScene";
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

const unit = (id: number, owner: number, def: number, at = { x: 20.5, y: 15.5 }): Row => ({
  id,
  ...at,
  owner,
  def,
  kind: EntityKind.unit,
});

describe("ownUnitIds", () => {
  it("lists only the player's units, not structures or enemies", () => {
    const rows: Row[] = [
      unit(4, OWN, TANK),
      unit(5, ENEMY, TANK),
      { id: 6, x: 5, y: 5, owner: OWN, def: FACTORY, kind: EntityKind.structure },
      unit(7, OWN, HARVESTER),
    ];
    expect(ownUnitIds(view(rows), OWN)).toEqual([4, 7]);
  });
});

const WHOLE = { left: 0, top: 0, right: 800, bottom: 600 };
const NEAR = { x: 20.5, y: 15.5 };
const BEFORE = { x: 16.5, y: 12.5 };
const AFTER = { x: 24.5, y: 18.5 };

function pixelOf(at: { x: number; y: number }): { sx: number; sy: number } {
  const [point] = unitScreenPoints(view([unit(5, OWN, TANK, at)]));
  return point;
}

function sameTypeWith(far: { x: number; y: number }, visible: Partial<Viewport>): number[] {
  const rows = [unit(4, OWN, TANK, NEAR), unit(5, OWN, TANK, far)];
  return sameTypeOnScreen(view(rows), 4, { ...WHOLE, ...visible }, OWN);
}

describe("sameTypeOnScreen", () => {
  it("returns own units of the clicked unit's type that are on screen", () => {
    const rows = [
      unit(4, OWN, TANK),
      unit(5, OWN, TANK, { x: 22.5, y: 15.5 }),
      unit(6, OWN, HARVESTER, { x: 21.5, y: 15.5 }),
      unit(7, ENEMY, TANK, { x: 23.5, y: 15.5 }),
    ];
    expect(sameTypeOnScreen(view(rows), 4, WHOLE, OWN)).toEqual([4, 5]);
  });

  it("puts the test units on the expected sides of the clicked one", () => {
    const near = pixelOf(NEAR);
    expect(pixelOf(BEFORE).sx).toBeLessThan(near.sx);
    expect(pixelOf(BEFORE).sy).toBeLessThan(near.sy);
    expect(pixelOf(AFTER).sx).toBeGreaterThan(near.sx);
    expect(pixelOf(AFTER).sy).toBeGreaterThan(near.sy);
  });

  const EDGES = {
    left: { far: BEFORE, axis: "sx", edge: (n: number) => ({ left: n }), step: 1 },
    top: { far: BEFORE, axis: "sy", edge: (n: number) => ({ top: n }), step: 1 },
    right: { far: AFTER, axis: "sx", edge: (n: number) => ({ right: n }), step: -1 },
    bottom: { far: AFTER, axis: "sy", edge: (n: number) => ({ bottom: n }), step: -1 },
  } as const;

  it.each(Object.keys(EDGES) as (keyof typeof EDGES)[])(
    "keeps a unit exactly on the %s edge and drops one just outside",
    (name) => {
      const { far, axis, edge, step } = EDGES[name];
      const at = pixelOf(far)[axis];
      expect(sameTypeWith(far, edge(at + step))).toEqual([4]);
      expect(sameTypeWith(far, edge(at))).toEqual([4, 5]);
    },
  );

  it("drops units hidden under a covered part of the screen", () => {
    const { sx, sy } = pixelOf(AFTER);
    const panel = { left: sx - 5, top: sy - 5, right: sx + 5, bottom: sy + 5 };
    expect(sameTypeWith(AFTER, { covered: panel })).toEqual([4]);
    expect(sameTypeWith(AFTER, { covered: { ...panel, left: sx + 1 } })).toEqual([4, 5]);
    expect(sameTypeWith(AFTER, { covered: { ...panel, right: sx - 1 } })).toEqual([4, 5]);
    expect(sameTypeWith(AFTER, { covered: { ...panel, top: sy + 1 } })).toEqual([4, 5]);
    expect(sameTypeWith(AFTER, { covered: { ...panel, bottom: sy - 1 } })).toEqual([4, 5]);
  });

  it("returns nothing for an enemy or unknown unit", () => {
    const rows = [unit(4, ENEMY, TANK), unit(5, OWN, TANK)];
    expect(sameTypeOnScreen(view(rows), 4, WHOLE, OWN)).toEqual([]);
    expect(sameTypeOnScreen(view(rows), 99, WHOLE, OWN)).toEqual([]);
  });
});

describe("groupCentre", () => {
  it("is the mean cell of the units that are present", () => {
    const rows = [
      unit(4, OWN, TANK, { x: 10.5, y: 4.5 }),
      unit(5, OWN, TANK, { x: 20.5, y: 8.5 }),
      unit(6, OWN, TANK, { x: 90.5, y: 90.5 }),
    ];
    expect(groupCentre(view(rows), [4, 5, 77])).toEqual({ x: 15, y: 6 });
  });

  it("has no centre when none of the units are present", () => {
    expect(groupCentre(view([]), [4])).toBeUndefined();
    expect(groupCentre(view([unit(4, OWN, TANK)]), [])).toBeUndefined();
  });
});

describe("unitCell", () => {
  it("gives the cell a unit stands in", () => {
    expect(unitCell(view([unit(4, OWN, TANK, { x: 12.7, y: 3.2 })]), 4)).toEqual({ x: 12, y: 3 });
    expect(unitCell(view([]), 4)).toBeUndefined();
  });
});
