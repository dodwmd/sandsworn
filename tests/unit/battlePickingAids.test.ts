// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NullEngine, NullEngineOptions } from "@babylonjs/core/Engines/nullEngine";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import {
  ownUnitIds,
  sameTypeOnScreen,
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
const VIEWPORT = { width: 800, height: 600 };
const OWN = 0;
const ENEMY = 1;

let engine: NullEngine;
let view: (rows: readonly Row[]) => PickingView;

beforeEach(() => {
  const options = new NullEngineOptions();
  options.renderWidth = VIEWPORT.width;
  options.renderHeight = VIEWPORT.height;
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

describe("sameTypeOnScreen", () => {
  it("returns own units of the clicked unit's type that are on screen", () => {
    const rows = [
      unit(4, OWN, TANK),
      unit(5, OWN, TANK, { x: 22.5, y: 15.5 }),
      unit(6, OWN, HARVESTER, { x: 21.5, y: 15.5 }),
      unit(7, ENEMY, TANK, { x: 23.5, y: 15.5 }),
    ];
    expect(sameTypeOnScreen(view(rows), 4, VIEWPORT, OWN)).toEqual([4, 5]);
  });

  it("leaves out units that are off screen", () => {
    const rows = [unit(4, OWN, TANK), unit(5, OWN, TANK, { x: 38.5, y: 28.5 })];
    expect(sameTypeOnScreen(view(rows), 4, { width: 500, height: 300 }, OWN)).toEqual([4]);
  });

  it("leaves out units beyond the right edge", () => {
    const rows = [unit(4, OWN, TANK), unit(5, OWN, TANK, { x: 30.5, y: 15.5 })];
    expect(sameTypeOnScreen(view(rows), 4, { width: 450, height: 600 }, OWN)).toEqual([4]);
    expect(sameTypeOnScreen(view(rows), 4, VIEWPORT, OWN)).toEqual([4, 5]);
  });

  it("returns nothing for an enemy or unknown unit", () => {
    const rows = [unit(4, ENEMY, TANK), unit(5, OWN, TANK)];
    expect(sameTypeOnScreen(view(rows), 4, VIEWPORT, OWN)).toEqual([]);
    expect(sameTypeOnScreen(view(rows), 99, VIEWPORT, OWN)).toEqual([]);
  });
});

describe("unitCell", () => {
  it("gives the cell a unit stands in", () => {
    expect(unitCell(view([unit(4, OWN, TANK, { x: 12.7, y: 3.2 })]), 4)).toEqual({ x: 12, y: 3 });
    expect(unitCell(view([]), 4)).toBeUndefined();
  });
});
