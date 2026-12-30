// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NullEngine, NullEngineOptions } from "@babylonjs/core/Engines/nullEngine";
import { createRtsCamera } from "../../src/render/camera";
import type { ScreenPoint } from "../../src/render/picking";
import { createRenderScene } from "../../src/render/renderScene";
import { cellAtScreen, createProjector, type GroundProjector } from "../../src/render/scenePicking";
import { bindBattleInput, type BattleInput } from "../../src/ui/battleInput";
import type { SelectedUnit, UnitCommand } from "../../src/ui/commands";
import { mouse, sizedElement } from "./support/pointerFixture";

const MAP = { width: 24, height: 14 };
const BUFFER = { width: 1024, height: 512 };
const PLAYER = 0;
const NORTH_UNIT = 4;
const SOUTH_UNIT = 8;
const WEST_UNIT = 2;
const EAST_UNIT = 6;

const worldCells = [
  { id: NORTH_UNIT, x: 12.5, z: 3.5 },
  { id: SOUTH_UNIT, x: 12.5, z: 10.5 },
  { id: WEST_UNIT, x: 6.5, z: 7.5 },
  { id: EAST_UNIT, x: 18.5, z: 7.5 },
];

const selectedUnit = (id: number): SelectedUnit => ({
  id,
  owner: PLAYER,
  armed: true,
  lifts: false,
  harvests: false,
});

let engine: NullEngine;
let input: BattleInput;
let canvas: HTMLCanvasElement;
let project: GroundProjector;
const submit = vi.fn<(commands: readonly UnitCommand[]) => void>();

beforeEach(() => {
  vi.resetAllMocks();
  const options = new NullEngineOptions();
  options.renderWidth = BUFFER.width;
  options.renderHeight = BUFFER.height;
  engine = new NullEngine(options);
  const scene = createRenderScene(engine);
  createRtsCamera(scene, MAP).camera.target.set(12.5, 0, 7.5);
  canvas = sizedElement("canvas", BUFFER.width, BUFFER.height);
  project = createProjector(scene, engine);
  const unitPoints = (): ScreenPoint[] =>
    worldCells.flatMap(({ id, x, z }) => {
      const at = project({ x, z });
      return at ? [{ id, sx: at.sx, sy: at.sy, owner: PLAYER }] : [];
    });
  input = bindBattleInput({
    player: PLAYER,
    canvas,
    cursor: { set: () => undefined },
    host: document.body,
    unitPoints,
    lookup: (id) => (worldCells.some((c) => c.id === id) ? selectedUnit(id) : undefined),
    targetAt: (screen) => {
      const cell = cellAtScreen(scene, screen, MAP);
      return cell ? { kind: "ground", ...cell } : null;
    },
    submit,
  });
});

afterEach(() => {
  input.dispose();
  engine.dispose();
  document.body.replaceChildren();
});

const centreX = BUFFER.width / 2;
const centreY = BUFFER.height / 2;

function boxSelect(x0: number, y0: number, x1: number, y1: number): void {
  mouse(canvas, "mousedown", [x0, y0]);
  mouse(window, "mouseup", [x1, y1]);
}

function rightClickCell(sx: number, sy: number): { x: number; y: number } {
  submit.mockClear();
  mouse(canvas, "contextmenu", [sx, sy], { button: 2 });
  const command = submit.mock.calls[0]?.[0][0] as { x: number; y: number };
  return { x: command.x, y: command.y };
}

describe("north-up picking through the real camera", () => {
  it("a box over the top half selects only the unit with the lower row y", () => {
    boxSelect(0, 0, BUFFER.width, centreY - 20);
    expect(input.selection()).toEqual([NORTH_UNIT]);
  });

  it("a box over the bottom half selects only the unit with the higher row y", () => {
    boxSelect(0, centreY + 20, BUFFER.width, BUFFER.height);
    expect(input.selection()).toEqual([SOUTH_UNIT]);
  });

  it("a box over the left half selects the unit with the lower column x", () => {
    boxSelect(0, centreY - 20, centreX - 20, centreY + 20);
    expect(input.selection()).toEqual([WEST_UNIT]);
  });

  it("moves to a cell whose row y shrinks toward the top of the screen", () => {
    boxSelect(0, 0, BUFFER.width, BUFFER.height);
    const up = rightClickCell(centreX, centreY - 30);
    const down = rightClickCell(centreX, centreY + 30);
    expect(up.y).toBeLessThan(down.y);
    expect(up.x).toBe(down.x);
  });

  it("moves to a cell whose column x grows toward the right of the screen", () => {
    boxSelect(0, 0, BUFFER.width, BUFFER.height);
    const left = rightClickCell(centreX - 80, centreY);
    const right = rightClickCell(centreX + 80, centreY);
    expect(left.x).toBeLessThan(right.x);
    expect(left.y).toBe(right.y);
  });

  it("clicking the projected position of a unit selects exactly that unit", () => {
    const at = project({ x: 18.5, z: 7.5 });
    expect(at).not.toBeNull();
    mouse(canvas, "mousedown", [at?.sx ?? 0, at?.sy ?? 0]);
    mouse(window, "mouseup", [at?.sx ?? 0, at?.sy ?? 0]);
    expect(input.selection()).toEqual([EAST_UNIT]);
  });

  it("a box over the whole screen selects every unit", () => {
    boxSelect(0, 0, BUFFER.width, BUFFER.height);
    expect(input.selection()).toEqual([WEST_UNIT, NORTH_UNIT, EAST_UNIT, SOUTH_UNIT]);
  });
});
