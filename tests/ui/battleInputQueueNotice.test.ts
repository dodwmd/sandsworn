// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bindBattleInput, type BattleInput } from "../../src/ui/battleInput";
import { ATTACK_MOVE_KEY } from "../../src/ui/bindings";
import type { ClickTarget, SelectedUnit } from "../../src/ui/commands";
import { QUEUE_SKIPPED_NOTICE } from "../../src/ui/commands";
import { SelectionStore } from "../../src/ui/selectionStore";
import { createCanvas, mouse, press } from "./support/pointerFixture";

const OWN = 0;
const trooper: SelectedUnit = { id: 1, owner: OWN, armed: true, lifts: false, harvests: false };
const harvester: SelectedUnit = { id: 2, owner: OWN, armed: false, lifts: false, harvests: true };
const ground: ClickTarget = { kind: "ground", x: 4, y: 6 };
const enemy: ClickTarget = {
  kind: "entity",
  id: 9,
  owner: 1,
  unitClass: "infantry",
  refinery: false,
  x: 4,
  y: 6,
};
let clicked: ClickTarget = ground;
const submit = vi.fn();
const notice = vi.fn();
let input: BattleInput | undefined;
let canvas: HTMLCanvasElement;

function bind(selected: SelectedUnit[]): void {
  const store = new SelectionStore();
  store.set(selected.map((unit) => unit.id));
  canvas = createCanvas();
  input = bindBattleInput({
    player: OWN,
    canvas,
    host: document.body,
    unitPoints: () => [],
    lookup: (id) => selected.find((unit) => unit.id === id),
    targetAt: () => clicked,
    submit,
    cursor: { set: () => undefined },
    selection: store,
    notice,
  });
}

const rightClick = (shiftKey: boolean): void => {
  mouse(canvas, "contextmenu", [5, 5], { button: 2, shiftKey });
};

beforeEach(() => {
  submit.mockReset();
  notice.mockReset();
  clicked = ground;
});

afterEach(() => {
  input?.dispose();
  document.body.replaceChildren();
});

describe("a queued order that leaves harvesters out", () => {
  it("says so on a shift right click", () => {
    bind([trooper, harvester]);
    rightClick(true);
    expect(notice).toHaveBeenCalledExactlyOnceWith(QUEUE_SKIPPED_NOTICE);
    expect(submit).toHaveBeenCalledExactlyOnceWith([
      { type: "move", unitIds: [1], x: 4, y: 6, queued: true },
    ]);
  });

  it("says so on a shift attack-move", () => {
    bind([trooper, harvester]);
    press(ATTACK_MOVE_KEY);
    mouse(canvas, "mousedown", [5, 5]);
    mouse(window, "mouseup", [5, 5], { shiftKey: true });
    expect(notice).toHaveBeenCalledExactlyOnceWith(QUEUE_SKIPPED_NOTICE);
  });

  it("stays quiet for a plain right click", () => {
    bind([trooper, harvester]);
    rightClick(false);
    expect(notice).not.toHaveBeenCalled();
  });

  it("stays quiet for a plain attack that only armed units can carry out", () => {
    bind([trooper, harvester]);
    clicked = enemy;
    rightClick(false);
    expect(notice).not.toHaveBeenCalled();
    expect(submit).toHaveBeenCalledExactlyOnceWith([{ type: "attack", unitIds: [1], targetId: 9 }]);
  });

  it("stays quiet for a queued attack, which harvesters never join", () => {
    bind([trooper, harvester]);
    clicked = enemy;
    rightClick(true);
    expect(notice).not.toHaveBeenCalled();
    expect(submit).toHaveBeenCalledExactlyOnceWith([
      { type: "attack", unitIds: [1], targetId: 9, queued: true },
    ]);
  });

  it("stays quiet when nothing was left out", () => {
    bind([trooper]);
    rightClick(true);
    expect(notice).not.toHaveBeenCalled();
  });

  it("leaves a harvester-only selection to the sim's own refusal", () => {
    bind([harvester]);
    rightClick(true);
    expect(notice).not.toHaveBeenCalled();
    expect(submit).toHaveBeenCalledExactlyOnceWith([
      { type: "move", unitIds: [2], x: 4, y: 6, queued: true },
    ]);
  });
});
