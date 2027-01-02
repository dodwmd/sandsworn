// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ScreenPoint } from "../../src/render/picking";
import type { ClickTarget, SelectedUnit } from "../../src/ui/commands";
import { bindBattleInput, type BattleInput } from "../../src/ui/battleInput";
import { createCanvas, mouse, press } from "./support/pointerFixture";

const PLAYER = 0;
const ENEMY = 1;
const CELL_PX = 10;

const unit = (id: number, armed: boolean): SelectedUnit => ({
  id,
  owner: id === 9 ? ENEMY : PLAYER,
  armed,
  lifts: false,
  harvests: false,
});

const units = new Map<number, SelectedUnit>([
  [3, unit(3, true)],
  [7, unit(7, true)],
  [9, unit(9, true)],
  [12, unit(12, false)],
]);

const points: ScreenPoint[] = [
  { id: 3, sx: 130, sy: 80, owner: PLAYER },
  { id: 7, sx: 100, sy: 200, owner: PLAYER },
  { id: 9, sx: 110, sy: 205, owner: ENEMY },
  { id: 12, sx: 300, sy: 40, owner: PLAYER },
];

function targetAt({ sx, sy }: { sx: number; sy: number }): ClickTarget | null {
  const hit = points.find((p) => Math.hypot(p.sx - sx, p.sy - sy) <= 5);
  const cell = { x: Math.floor(sx / CELL_PX), y: Math.floor(sy / CELL_PX) };
  if (sx < 0 || sy < 0) return null;
  if (!hit) return { kind: "ground", ...cell };
  return {
    kind: "entity",
    ...cell,
    id: hit.id,
    owner: hit.owner,
    unitClass: "infantry",
    refinery: false,
  };
}

let canvas: HTMLCanvasElement;
let host: HTMLElement;
let input: BattleInput;
let alive: Map<number, SelectedUnit>;
const submit = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  alive = new Map(units);
  canvas = createCanvas();
  host = document.createElement("div");
  document.body.append(host);
  input = bindBattleInput({
    player: PLAYER,
    canvas,
    cursor: { set: () => undefined },
    host,
    unitPoints: () => points,
    lookup: (id) => alive.get(id),
    targetAt,
    submit,
  });
});

afterEach(() => {
  input.dispose();
  document.body.replaceChildren();
});

type Pixel = readonly [number, number];

function drag([x0, y0]: Pixel, [x1, y1]: Pixel, keys = {}): void {
  mouse(canvas, "mousedown", [x0, y0]);
  mouse(window, "mouseup", [x1, y1], keys);
}

const click = (x: number, y: number, keys = {}): void => {
  drag([x, y], [x, y], keys);
};

describe("click selection", () => {
  it("selects the own unit under the pointer", () => {
    click(103, 198);
    expect(input.selection()).toEqual([7]);
  });

  it("replaces the previous selection", () => {
    click(103, 198);
    click(128, 82);
    expect(input.selection()).toEqual([3]);
  });

  it("clears the selection on empty ground", () => {
    click(103, 198);
    click(500, 500);
    expect(input.selection()).toEqual([]);
  });

  it("never selects an enemy unit", () => {
    click(100, 200);
    click(115, 215);
    expect(input.selection()).toEqual([]);
  });
});

describe("box, add and toggle", () => {
  it("selects own units inside the box, sorted, skipping enemies", () => {
    drag([80, 60], [150, 220]);
    expect(input.selection()).toEqual([3, 7]);
  });

  it("adds with shift", () => {
    click(300, 40);
    click(100, 200, { shiftKey: true });
    expect(input.selection()).toEqual([7, 12]);
  });

  it("toggles one unit off and on with ctrl-click", () => {
    drag([80, 60], [150, 220]);
    click(130, 80, { ctrlKey: true });
    expect(input.selection()).toEqual([7]);
    click(130, 80, { ctrlKey: true });
    expect(input.selection()).toEqual([3, 7]);
  });

  it("keeps the selection when a modified click hits nothing", () => {
    click(100, 200);
    click(500, 500, { shiftKey: true });
    click(500, 500, { ctrlKey: true });
    expect(input.selection()).toEqual([7]);
  });

  it("shows the selection box while dragging and hides it on release", () => {
    mouse(canvas, "mousedown", [80, 60]);
    mouse(window, "mousemove", [150, 220]);
    const box = host.querySelector<HTMLElement>(".ui-selection-box");
    expect(box?.hidden).toBe(false);
    expect(box?.style.left).toBe("90px");
    expect(box?.style.top).toBe("80px");
    mouse(window, "mouseup", [150, 220]);
    expect(box?.hidden).toBe(true);
  });
});

describe("orders", () => {
  it("right-click on ground moves the selection to the cell", () => {
    drag([80, 60], [150, 220]);
    mouse(canvas, "contextmenu", [355, 247], { button: 2 });
    expect(submit).toHaveBeenCalledWith([{ type: "move", unitIds: [3, 7], x: 35, y: 24 }]);
  });

  it("right-click on an enemy attacks with the armed units only", () => {
    click(100, 200);
    click(300, 40, { shiftKey: true });
    mouse(canvas, "contextmenu", [110, 205], { button: 2 });
    expect(submit).toHaveBeenCalledWith([{ type: "attack", unitIds: [7], targetId: 9 }]);
  });

  it("sends nothing without a selection", () => {
    mouse(canvas, "contextmenu", [355, 247], { button: 2 });
    expect(submit).not.toHaveBeenCalled();
  });

  it("sends nothing when the click is off the map", () => {
    click(100, 200);
    mouse(canvas, "contextmenu", [-3, 50], { button: 2 });
    expect(submit).not.toHaveBeenCalled();
  });

  it("drops units that no longer exist", () => {
    drag([80, 60], [150, 220]);
    alive.delete(3);
    mouse(canvas, "contextmenu", [355, 247], { button: 2 });
    expect(input.selection()).toEqual([7]);
    expect(submit).toHaveBeenCalledWith([{ type: "move", unitIds: [7], x: 35, y: 24 }]);
  });
});

describe("stop hotkey", () => {
  it("X stops the selected units", () => {
    drag([80, 60], [150, 220]);
    press("KeyX");
    expect(submit).toHaveBeenCalledWith([{ type: "stop", unitIds: [3, 7] }]);
  });

  it("X skips units that no longer exist", () => {
    drag([80, 60], [150, 220]);
    alive.delete(3);
    press("KeyX");
    expect(submit).toHaveBeenCalledWith([{ type: "stop", unitIds: [7] }]);
  });

  it("X without a selection sends nothing", () => {
    press("KeyX");
    expect(submit).not.toHaveBeenCalled();
  });

  it("S does not stop: it stays the camera pan key", () => {
    drag([80, 60], [150, 220]);
    press("KeyS");
    expect(submit).not.toHaveBeenCalled();
  });
});

describe("dispose", () => {
  it("removes the box and ignores further input", () => {
    input.dispose();
    expect(host.querySelector(".ui-selection-box")).toBeNull();
    click(100, 200);
    press("KeyX");
    expect(input.selection()).toEqual([]);
    expect(submit).not.toHaveBeenCalled();
  });
});

describe("click selection through the shared pixel picker", () => {
  function bindWith(
    entityAt: NonNullable<Parameters<typeof bindBattleInput>[0]["entityAt"]>,
  ): void {
    input.dispose();
    input = bindBattleInput({
      player: PLAYER,
      canvas,
      cursor: { set: () => undefined },
      host,
      unitPoints: () => points,
      lookup: (id) => alive.get(id),
      targetAt,
      entityAt,
      submit,
    });
  }

  it("selects the unit the picker names, not the nearest unit point", () => {
    bindWith(() => ({ id: 12, owner: PLAYER, structure: false }));
    click(103, 198);
    expect(input.selection()).toEqual([12]);
  });

  it("selects nothing when the picker names an enemy or a structure in front of a unit", () => {
    bindWith(() => ({ id: 9, owner: ENEMY, structure: false }));
    click(103, 198);
    expect(input.selection()).toEqual([]);
    bindWith(() => ({ id: 40, owner: PLAYER, structure: true }));
    click(103, 198);
    expect(input.selection()).toEqual([]);
  });

  it("still boxes units by their points when dragging", () => {
    bindWith(() => undefined);
    drag([80, 60], [150, 220]);
    expect(input.selection()).toEqual([3, 7]);
  });

  it("asks the picker at the centre of a click-sized rect that moved a little", () => {
    const entityAt = vi.fn(() => undefined);
    bindWith(entityAt);
    drag([100, 200], [102, 203]);
    expect(entityAt).toHaveBeenLastCalledWith({ sx: 101, sy: 201.5 });
  });

  it("does not put an own structure into the unit selection with shift", () => {
    bindWith(() => ({ id: 40, owner: PLAYER, structure: true }));
    click(100, 200, { shiftKey: true });
    expect(input.selection()).toEqual([]);
  });

  it("adds the named unit with shift", () => {
    bindWith(({ sx }) => ({ id: sx > 200 ? 12 : 7, owner: PLAYER, structure: false }));
    click(100, 200);
    click(300, 40, { shiftKey: true });
    expect(input.selection()).toEqual([7, 12]);
  });
});

describe("shift right click queues", () => {
  const rightClick = (x: number, y: number, keys = {}): void => {
    mouse(canvas, "contextmenu", [x, y], { button: 2, ...keys });
  };

  it("sends a plain move without the queued flag", () => {
    click(103, 198);
    rightClick(400, 300);
    expect(submit).toHaveBeenLastCalledWith([{ type: "move", unitIds: [7], x: 40, y: 30 }]);
  });

  it("appends a move with shift", () => {
    click(103, 198);
    rightClick(400, 300, { shiftKey: true });
    expect(submit).toHaveBeenLastCalledWith([
      { type: "move", unitIds: [7], x: 40, y: 30, queued: true },
    ]);
  });

  it("appends an attack on an enemy with shift", () => {
    click(103, 198);
    rightClick(110, 205, { shiftKey: true });
    expect(submit).toHaveBeenLastCalledWith([
      { type: "attack", unitIds: [7], targetId: 9, queued: true },
    ]);
  });
});
