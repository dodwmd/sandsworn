// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ScreenPoint } from "../../src/render/picking";
import { bindBattleInput, type BattleInput } from "../../src/ui/battleInput";
import { ATTACK_MOVE_KEY } from "../../src/ui/bindings";
import type { ClickTarget, SelectedUnit } from "../../src/ui/commands";
import { createCanvas, mouse, press } from "./support/pointerFixture";

const PLAYER = 0;
const CELL_PX = 10;

const unit = (id: number): SelectedUnit => ({
  id,
  owner: PLAYER,
  armed: true,
  lifts: false,
  harvests: false,
});

const units = new Map<number, SelectedUnit>([
  [3, unit(3)],
  [7, unit(7)],
]);

const points: ScreenPoint[] = [
  { id: 3, sx: 130, sy: 80, owner: PLAYER },
  { id: 7, sx: 100, sy: 200, owner: PLAYER },
];

function targetAt({ sx, sy }: { sx: number; sy: number }): ClickTarget {
  return { kind: "ground", x: Math.floor(sx / CELL_PX), y: Math.floor(sy / CELL_PX) };
}

let canvas: HTMLCanvasElement;
let input: BattleInput;
const submit = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  canvas = createCanvas();
  input = bindBattleInput({
    player: PLAYER,
    canvas,
    cursor: { set: () => undefined },
    host: document.body,
    unitPoints: () => points,
    lookup: (id) => units.get(id),
    targetAt,
    submit,
  });
  mouse(canvas, "mousedown", [80, 60]);
  mouse(window, "mouseup", [150, 220]);
});

afterEach(() => {
  input.dispose();
  document.body.replaceChildren();
});

function commitAttackMove(keys: { shiftKey?: boolean }): void {
  press(ATTACK_MOVE_KEY);
  mouse(canvas, "mousedown", [205, 305]);
  mouse(window, "mouseup", [205, 305], keys);
}

describe("shift attack-move", () => {
  it("appends the attack-move when shift is held on the commit click", () => {
    commitAttackMove({ shiftKey: true });
    expect(submit).toHaveBeenCalledExactlyOnceWith([
      { type: "attackMove", unitIds: [3, 7], x: 20, y: 30, queued: true },
    ]);
  });

  it("sends a plain attack-move without shift", () => {
    commitAttackMove({});
    expect(submit).toHaveBeenCalledExactlyOnceWith([
      { type: "attackMove", unitIds: [3, 7], x: 20, y: 30 },
    ]);
  });
});
