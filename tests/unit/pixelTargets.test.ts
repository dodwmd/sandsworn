// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NullEngine, NullEngineOptions } from "@babylonjs/core/Engines/nullEngine";
import type { Scene } from "@babylonjs/core/scene";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import {
  clickTargetAt,
  hoverTargetAt,
  pickedEntityAt,
  type PixelTargeting,
} from "../../src/game/pixelTargets";
import { createShapeResolver } from "../../src/game/shapeResolver";
import { createUnitDefLookup } from "../../src/game/unitDefLookup";
import { createRtsCamera } from "../../src/render/camera";
import { createRenderScene } from "../../src/render/renderScene";
import { cellAtScreen, createProjector } from "../../src/render/scenePicking";
import { EntityKind } from "../../src/sim/defs";
import { defIndexOf } from "./support/defIndex";
import { snapshotOfRows, type Row } from "./support/snapshotFixtures";

const data = loadGameData(rawGameContent);
const TANK = defIndexOf(data, "medium-tank");
const INFANTRY = defIndexOf(data, "infantry");
const FACTORY = defIndexOf(data, "factory");
const YARD = defIndexOf(data, "yard");
const POWER = defIndexOf(data, "power");
const SWEEP_STEP_PX = 10;
const WIDTH = 800;
const HEIGHT = 600;

const ROWS: readonly Row[] = [
  { id: 1, x: 20, y: 15, owner: 0, def: YARD, kind: EntityKind.structure },
  { id: 2, x: 24, y: 14, owner: 1, def: FACTORY, kind: EntityKind.structure },
  { id: 3, x: 17, y: 12, owner: 0, def: POWER, kind: EntityKind.structure },
  { id: 4, x: 22.5, y: 18.5, owner: 0, def: TANK, kind: EntityKind.unit },
  { id: 5, x: 20.4, y: 17.6, owner: 0, def: INFANTRY, kind: EntityKind.unit },
  { id: 6, x: 23.2, y: 16.4, owner: 1, def: TANK, kind: EntityKind.unit },
  { id: 7, x: 25.5, y: 13.4, owner: 1, def: INFANTRY, kind: EntityKind.unit },
];

let engine: NullEngine;
let scene: Scene;
let targeting: PixelTargeting;

beforeEach(() => {
  const options = new NullEngineOptions();
  options.renderWidth = WIDTH;
  options.renderHeight = HEIGHT;
  engine = new NullEngine(options);
  scene = createRenderScene(engine);
  createRtsCamera(scene, { width: 40, height: 30 }).camera.target.set(21.5, 0, 15.5);
  const project = createProjector(scene, engine);
  const level = {
    width: 40,
    height: 30,
    terrain: new Uint8Array(1200),
    slab: new Uint8Array(1200),
  };
  const picking = {
    snapshot: snapshotOfRows(1, ROWS),
    project,
    shapeOf: createShapeResolver(data),
    unitDefOf: createUnitDefLookup(data),
    isRefinery: () => false,
  };
  targeting = {
    scene,
    level,
    view: () => picking,
  };
});

afterEach(() => {
  engine.dispose();
});

function sweep(): { sx: number; sy: number }[] {
  const points: { sx: number; sy: number }[] = [];
  for (let sy = 0; sy < HEIGHT; sy += SWEEP_STEP_PX)
    for (let sx = 0; sx < WIDTH; sx += SWEEP_STEP_PX) points.push({ sx, sy });
  return points;
}

const entityIdOf = (target: { kind: string; id?: number } | null): number | undefined =>
  target?.kind === "entity" ? target.id : undefined;

describe("order targets from a pixel", () => {
  it("carries the clicked cell for a structure and a ground target on bare ground", () => {
    let structureChecked = false;
    let groundChecked = false;
    for (const pixel of sweep()) {
      const target = clickTargetAt(targeting, pixel);
      const cell = cellAtScreen(scene, pixel, targeting.level);
      if (target?.kind === "entity" && cell && target.id === 1) {
        expect(target).toMatchObject({ x: cell.x, y: cell.y });
        structureChecked = true;
      }
      if (target?.kind === "ground") {
        expect(target).toMatchObject({ x: cell?.x, y: cell?.y });
        groundChecked = true;
      }
    }
    expect(structureChecked).toBe(true);
    expect(groundChecked).toBe(true);
  });
});

describe("what is under a pixel", () => {
  it("is the same entity for the tip, the order click and the selecting click at every pixel", () => {
    let named = 0;
    const structures = new Set<number>();
    const units = new Set<number>();
    for (const pixel of sweep()) {
      const tip = entityIdOf(hoverTargetAt(targeting, pixel));
      const order = entityIdOf(clickTargetAt(targeting, pixel));
      const picked = pickedEntityAt(targeting, pixel);
      expect(order, `order at ${String(pixel.sx)},${String(pixel.sy)}`).toBe(tip);
      expect(picked?.id, `select at ${String(pixel.sx)},${String(pixel.sy)}`).toBe(tip);
      if (tip === undefined) continue;
      named++;
      (picked?.structure === true ? structures : units).add(tip);
    }
    expect(named).toBeGreaterThan(50);
    expect([...structures].sort((a, b) => a - b)).toEqual([1, 2, 3]);
    expect([...units].sort((a, b) => a - b)).toEqual([4, 5, 6, 7]);
  });
});
