// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bindBattleInput, type BattleInput } from "../../src/ui/battleInput";
import type { ClickTarget, SelectedUnit } from "../../src/ui/commands";
import { DROP_ON_GROUND_NOTICE } from "../../src/ui/liftInput";
import { SelectionStore } from "../../src/ui/selectionStore";
import { createCanvas, mouse } from "./support/pointerFixture";

const LIFTER = 3;
const VEHICLE = 8;
const OWN = 0;
const ENEMY = 1;
const LIFTER_UNIT: SelectedUnit = {
  id: LIFTER,
  owner: OWN,
  armed: false,
  lifts: true,
  harvests: false,
};
const GROUND: ClickTarget = { kind: "ground", x: 4, y: 6 };
const submit = vi.fn();
const notice = vi.fn();
let input: BattleInput | undefined;
let canvas: HTMLCanvasElement;
let target: ClickTarget;
let carrying = false;
let lookupUnit: SelectedUnit = LIFTER_UNIT;

function entity(
  id: number,
  owner: number,
  unitClass: "vehicle" | "infantry",
  refinery = false,
): Extract<ClickTarget, { kind: "entity" }> {
  return { kind: "entity", id, owner, unitClass, refinery, x: 4, y: 6 };
}

function bind(): void {
  const store = new SelectionStore();
  store.set([LIFTER]);
  canvas = createCanvas();
  input = bindBattleInput({
    player: OWN,
    canvas,
    host: document.body,
    unitPoints: () => [],
    lookup: () => lookupUnit,
    targetAt: () => target,
    submit,
    cursor: { set: () => undefined },
    selection: store,
    lift: { carrying: () => carrying, notice },
  });
}

const rightClick = (options: { metaKey?: boolean } = {}): void => {
  mouse(canvas, "contextmenu", [5, 5], { button: 2, ...options });
};

beforeEach(() => {
  submit.mockReset();
  notice.mockReset();
  carrying = false;
  lookupUnit = LIFTER_UNIT;
  target = { kind: "ground", x: 4, y: 6 };
  bind();
});

afterEach(() => {
  input?.dispose();
  document.body.replaceChildren();
});

describe("lifter right click", () => {
  it("picks up a friendly ground vehicle", () => {
    target = entity(VEHICLE, OWN, "vehicle");
    rightClick();
    expect(submit).toHaveBeenCalledExactlyOnceWith([
      { type: "liftPickup", lifterId: LIFTER, targetId: VEHICLE },
    ]);
  });

  it("sets the cargo down on free ground when carrying", () => {
    carrying = true;
    rightClick();
    expect(submit).toHaveBeenCalledExactlyOnceWith([
      { type: "liftDrop", lifterId: LIFTER, x: 4, y: 6 },
    ]);
  });

  it("moves when empty and the click is on ground", () => {
    rightClick();
    expect(submit).toHaveBeenCalledExactlyOnceWith([
      { type: "move", unitIds: [LIFTER], x: 4, y: 6 },
    ]);
  });

  it.each([
    ["a friendly non-vehicle", entity(VEHICLE, OWN, "infantry")],
    ["an enemy vehicle", entity(VEHICLE, ENEMY, "vehicle")],
  ])("sends nothing and shows a notice on %s", (_name, clicked) => {
    target = clicked;
    rightClick();
    expect(submit).not.toHaveBeenCalled();
    expect(notice).toHaveBeenCalledExactlyOnceWith("Lifters only carry your own vehicles");
  });

  it("tells a carrying lifter to use free ground when the click is not ground", () => {
    carrying = true;
    target = entity(VEHICLE, ENEMY, "vehicle");
    rightClick();
    expect(notice).toHaveBeenCalledExactlyOnceWith(DROP_ON_GROUND_NOTICE);
  });

  it("does not drop an empty lifter onto ground", () => {
    rightClick();
    expect(submit.mock.calls.flat(2).map((c: { type: string }) => c.type)).toEqual(["move"]);
  });
});

describe("Meta held on a right click", () => {
  const refinery: ClickTarget = entity(VEHICLE, OWN, "infantry", true);
  it.each([
    ["an own vehicle", entity(VEHICLE, OWN, "vehicle")],
    ["free ground", GROUND],
    ["an enemy", entity(VEHICLE, ENEMY, "vehicle")],
    ["a structure", { ...entity(VEHICLE, ENEMY, "infantry"), unitClass: undefined }],
    ["a refinery", refinery],
  ])("sends a plain move onto %s", (_name, clicked) => {
    carrying = true;
    target = clicked;
    rightClick({ metaKey: true });
    expect(submit).toHaveBeenCalledExactlyOnceWith([
      { type: "move", unitIds: [LIFTER], x: 4, y: 6 },
    ]);
    expect(notice).not.toHaveBeenCalled();
  });

  it("moves harvesters onto their refinery instead of unloading", () => {
    lookupUnit = { ...LIFTER_UNIT, lifts: false, harvests: true };
    rightClick({ metaKey: true });
    target = refinery;
    rightClick({ metaKey: true });
    expect(submit.mock.calls.flat(2).map((c: { type: string }) => c.type)).toEqual([
      "move",
      "move",
    ]);
  });
});
