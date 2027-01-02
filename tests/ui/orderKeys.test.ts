// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ScreenPoint } from "../../src/render/picking";
import { bindBattleInput, type BattleInput } from "../../src/ui/battleInput";
import { ATTACK_MOVE_KEY, DISMISS_KEY, HOLD_KEY, STOP_KEY } from "../../src/ui/bindings";
import type { ClickTarget, SelectedUnit } from "../../src/ui/commands";
import type { PlacementPorts } from "../../src/ui/placementInput";
import { createCanvas, mouse, press } from "./support/pointerFixture";

const PLAYER = 0;
const ENEMY = 1;
const CELL_PX = 10;

const unit = (id: number, owner: number): SelectedUnit => ({
  id,
  owner,
  armed: true,
  lifts: false,
  harvests: false,
});

const units = new Map<number, SelectedUnit>([
  [3, unit(3, PLAYER)],
  [7, unit(7, PLAYER)],
  [9, unit(9, ENEMY)],
]);

const points: ScreenPoint[] = [
  { id: 3, sx: 130, sy: 80, owner: PLAYER },
  { id: 7, sx: 100, sy: 200, owner: PLAYER },
  { id: 9, sx: 110, sy: 205, owner: ENEMY },
];

function targetAt({ sx, sy }: { sx: number; sy: number }): ClickTarget | null {
  if (sx < 0 || sy < 0) return null;
  return { kind: "ground", x: Math.floor(sx / CELL_PX), y: Math.floor(sy / CELL_PX) };
}

let canvas: HTMLCanvasElement;
let input: BattleInput;
let placing = false;
let overlay = false;
let placementStarted: () => void = () => undefined;
const startPlacement = (): void => {
  placing = true;
  placementStarted();
};
const submit = vi.fn();
const placement: PlacementPorts = {
  active: () => placing,
  hover: vi.fn(),
  press: vi.fn(),
  drag: vi.fn(),
  confirm: vi.fn(),
  cancel: vi.fn(),
  abort: vi.fn(),
  onStart: (listener) => {
    placementStarted = listener;
    return () => {
      placementStarted = () => undefined;
    };
  },
};

beforeEach(() => {
  vi.resetAllMocks();
  placing = false;
  overlay = false;
  canvas = createCanvas();
  const host = document.createElement("div");
  document.body.append(host);
  input = bindBattleInput({
    player: PLAYER,
    canvas,
    cursor: {
      set: (cursor) => {
        canvas.style.cursor = cursor;
      },
    },
    host,
    unitPoints: () => points,
    lookup: (id) => units.get(id),
    targetAt,
    submit,
    placement,
    overlayOpen: () => overlay,
  });
});

afterEach(() => {
  input.dispose();
  document.body.replaceChildren();
});

const click = (x: number, y: number): void => {
  mouse(canvas, "mousedown", [x, y]);
  mouse(window, "mouseup", [x, y]);
};

const selectBoth = (): void => {
  mouse(canvas, "mousedown", [80, 60]);
  mouse(window, "mouseup", [150, 220]);
};

describe("the armed cursor", () => {
  it("shows a crosshair on the canvas while attack-move waits for its click", () => {
    selectBoth();
    expect(canvas.style.cursor).toBe("");
    press(ATTACK_MOVE_KEY);
    expect(canvas.style.cursor).toBe("crosshair");
    click(205, 305);
    expect(canvas.style.cursor).toBe("");
  });

  it("clears the crosshair when the mode is cancelled", () => {
    selectBoth();
    press(ATTACK_MOVE_KEY);
    press(DISMISS_KEY);
    expect(canvas.style.cursor).toBe("");
    press(ATTACK_MOVE_KEY);
    mouse(canvas, "contextmenu", [205, 305], { button: 2 });
    expect(canvas.style.cursor).toBe("");
  });

  it("does not show a crosshair when nothing is selected to order", () => {
    press(ATTACK_MOVE_KEY);
    expect(canvas.style.cursor).toBe("");
  });

  it("clears the crosshair on dispose", () => {
    selectBoth();
    press(ATTACK_MOVE_KEY);
    input.dispose();
    expect(canvas.style.cursor).toBe("");
  });
});

describe("a placement starting while attack-move is armed", () => {
  it("drops the mode and the crosshair at once, before any click", () => {
    selectBoth();
    press(ATTACK_MOVE_KEY);
    expect(canvas.style.cursor).toBe("crosshair");
    startPlacement();
    expect(canvas.style.cursor).toBe("");
  });

  it("leaves nothing armed once the placement ends", () => {
    selectBoth();
    press(ATTACK_MOVE_KEY);
    startPlacement();
    placing = false;
    click(205, 305);
    expect(submit).not.toHaveBeenCalled();
    expect(input.selection()).toEqual([]);
  });
});

describe("after the input is disposed", () => {
  it("a placement start leaves the cursor alone", () => {
    selectBoth();
    press(ATTACK_MOVE_KEY);
    input.dispose();
    canvas.style.cursor = "crosshair";
    startPlacement();
    expect(canvas.style.cursor).toBe("crosshair");
  });
});

describe("hold key", () => {
  it("holds the selected own units", () => {
    selectBoth();
    press(HOLD_KEY);
    expect(submit).toHaveBeenCalledWith([{ type: "holdPosition", unitIds: [3, 7] }]);
  });

  it("sends nothing with an empty selection", () => {
    press(HOLD_KEY);
    expect(submit).not.toHaveBeenCalled();
  });
});

describe("attack-move key then click", () => {
  it("sends attackMove to the clicked cell for the selected units and keeps the selection", () => {
    selectBoth();
    press(ATTACK_MOVE_KEY);
    click(205, 305);
    expect(submit).toHaveBeenCalledTimes(1);
    expect(submit).toHaveBeenCalledWith([{ type: "attackMove", unitIds: [3, 7], x: 20, y: 30 }]);
    expect(input.selection()).toEqual([3, 7]);
  });

  it("is spent by one click: the next click selects again", () => {
    selectBoth();
    press(ATTACK_MOVE_KEY);
    click(205, 305);
    click(500, 500);
    expect(submit).toHaveBeenCalledTimes(1);
    expect(input.selection()).toEqual([]);
  });

  it("does not arm with nothing selected", () => {
    press(ATTACK_MOVE_KEY);
    click(103, 198);
    expect(submit).not.toHaveBeenCalled();
    expect(input.selection()).toEqual([7]);
  });

  it("is cancelled by a right click, which orders nothing", () => {
    selectBoth();
    press(ATTACK_MOVE_KEY);
    mouse(canvas, "contextmenu", [205, 305], { button: 2 });
    expect(submit).not.toHaveBeenCalled();
    click(500, 500);
    expect(submit).not.toHaveBeenCalled();
    expect(input.selection()).toEqual([]);
  });

  it("is cancelled by the dismiss key", () => {
    selectBoth();
    press(ATTACK_MOVE_KEY);
    press(DISMISS_KEY);
    click(500, 500);
    expect(submit).not.toHaveBeenCalled();
    expect(input.selection()).toEqual([]);
  });

  it("ignores a drag box and stays armed for the click", () => {
    selectBoth();
    press(ATTACK_MOVE_KEY);
    mouse(canvas, "mousedown", [300, 300]);
    mouse(window, "mouseup", [380, 380]);
    expect(submit).not.toHaveBeenCalled();
    expect(input.selection()).toEqual([3, 7]);
    click(205, 305);
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it("gives way when a structure is placed while it is armed", () => {
    selectBoth();
    press(ATTACK_MOVE_KEY);
    startPlacement();
    click(205, 305);
    expect(submit).not.toHaveBeenCalled();
    expect(canvas.style.cursor).toBe("");
    placing = false;
    click(500, 500);
    expect(input.selection()).toEqual([]);
  });

  it("hides the selection box while armed", () => {
    selectBoth();
    press(ATTACK_MOVE_KEY);
    mouse(canvas, "mousedown", [300, 300]);
    mouse(window, "mousemove", [380, 380]);
    expect(document.querySelector<HTMLElement>(".ui-selection-box")?.hidden).toBe(true);
    mouse(window, "mouseup", [380, 380]);
  });

  it("does not arm while a structure is being placed", () => {
    selectBoth();
    placing = true;
    press(ATTACK_MOVE_KEY);
    placing = false;
    click(500, 500);
    expect(submit).not.toHaveBeenCalled();
    expect(input.selection()).toEqual([]);
  });

  it("sends nothing when the click lands off the map but still ends the mode", () => {
    selectBoth();
    press(ATTACK_MOVE_KEY);
    click(-5, -5);
    expect(submit).not.toHaveBeenCalled();
  });
});

describe("order keys and the other order keys", () => {
  it("disarms attack-move when stop is pressed", () => {
    selectBoth();
    press(ATTACK_MOVE_KEY);
    press(STOP_KEY);
    expect(canvas.style.cursor).toBe("");
    click(500, 500);
    expect(submit).toHaveBeenCalledTimes(1);
    expect(submit).toHaveBeenCalledWith([{ type: "stop", unitIds: [3, 7] }]);
    expect(input.selection()).toEqual([]);
  });

  it("disarms attack-move when hold is pressed", () => {
    selectBoth();
    press(ATTACK_MOVE_KEY);
    press(HOLD_KEY);
    expect(canvas.style.cursor).toBe("");
    click(500, 500);
    expect(submit).toHaveBeenCalledTimes(1);
    expect(input.selection()).toEqual([]);
  });
});

describe("while the help overlay is open", () => {
  it("sends no hold or stop and does not arm attack-move", () => {
    selectBoth();
    overlay = true;
    press(HOLD_KEY);
    press(STOP_KEY);
    press(ATTACK_MOVE_KEY);
    expect(submit).not.toHaveBeenCalled();
    expect(canvas.style.cursor).toBe("");
    overlay = false;
    click(500, 500);
    expect(submit).not.toHaveBeenCalled();
    expect(input.selection()).toEqual([]);
  });

  it("still lets the dismiss key disarm an armed attack-move", () => {
    selectBoth();
    press(ATTACK_MOVE_KEY);
    overlay = true;
    press(DISMISS_KEY);
    expect(canvas.style.cursor).toBe("");
  });
});

describe("shift attack-move", () => {
  it("appends the attack-move when shift is held on the commit click", () => {
    selectBoth();
    press(ATTACK_MOVE_KEY);
    mouse(canvas, "mousedown", [205, 305]);
    mouse(window, "mouseup", [205, 305], { shiftKey: true });
    expect(submit).toHaveBeenLastCalledWith([
      { type: "attackMove", unitIds: [3, 7], x: 20, y: 30, queued: true },
    ]);
  });

  it("sends a plain attack-move without shift", () => {
    selectBoth();
    press(ATTACK_MOVE_KEY);
    click(205, 305);
    expect(submit).toHaveBeenLastCalledWith([
      { type: "attackMove", unitIds: [3, 7], x: 20, y: 30 },
    ]);
  });
});
