// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bindBattleInput, type BattleInput } from "../../src/ui/battleInput";
import type { ClickTarget, SelectedUnit } from "../../src/ui/commands";
import { SelectionStore } from "../../src/ui/selectionStore";
import { createCanvas, mouse } from "./support/pointerFixture";

const LIFTER = 3;
const VEHICLE = 8;
const OWN = 0;
const LIFTER_UNIT: SelectedUnit = {
  id: LIFTER,
  owner: OWN,
  armed: false,
  lifts: true,
  harvests: false,
};
const submit = vi.fn();
let input: BattleInput | undefined;
let canvas: HTMLCanvasElement;
let target: ClickTarget;
let carrying = false;

const ownVehicle: ClickTarget = {
  kind: "entity",
  id: VEHICLE,
  owner: OWN,
  unitClass: "vehicle",
  refinery: false,
  x: 4,
  y: 6,
};

beforeEach(() => {
  submit.mockReset();
  carrying = false;
  target = { kind: "ground", x: 4, y: 6 };
  const store = new SelectionStore();
  store.set([LIFTER]);
  canvas = createCanvas();
  input = bindBattleInput({
    player: OWN,
    canvas,
    host: document.body,
    unitPoints: () => [],
    lookup: () => LIFTER_UNIT,
    targetAt: () => target,
    submit,
    cursor: { set: () => undefined },
    selection: store,
    lift: { carrying: () => carrying, notice: () => undefined },
  });
});

afterEach(() => {
  input?.dispose();
  document.body.replaceChildren();
});

const rightClick = (options: { shiftKey?: boolean; metaKey?: boolean }): void => {
  mouse(canvas, "contextmenu", [5, 5], { button: 2, ...options });
};

describe("Shift with a lifter selected", () => {
  it("picks up an own vehicle as a plain order, never queued", () => {
    target = ownVehicle;
    rightClick({ shiftKey: true });
    expect(submit).toHaveBeenCalledExactlyOnceWith([
      { type: "liftPickup", lifterId: LIFTER, targetId: VEHICLE },
    ]);
  });

  it("sets the cargo down as a plain order, never queued", () => {
    carrying = true;
    rightClick({ shiftKey: true });
    expect(submit).toHaveBeenCalledExactlyOnceWith([
      { type: "liftDrop", lifterId: LIFTER, x: 4, y: 6 },
    ]);
  });

  it("sends a plain move for Meta, even with Shift", () => {
    target = ownVehicle;
    rightClick({ shiftKey: true, metaKey: true });
    expect(submit).toHaveBeenCalledExactlyOnceWith([
      { type: "move", unitIds: [LIFTER], x: 4, y: 6 },
    ]);
  });

  it("queues a move on ground for an empty lifter", () => {
    rightClick({ shiftKey: true });
    expect(submit).toHaveBeenCalledExactlyOnceWith([
      { type: "move", unitIds: [LIFTER], x: 4, y: 6, queued: true },
    ]);
  });
});
