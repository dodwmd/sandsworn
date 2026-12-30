// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ScreenPoint } from "../../src/render/picking";
import type { ClickTarget, SelectedUnit } from "../../src/ui/commands";
import { SelectionStore } from "../../src/ui/selectionStore";
import { bindBattleInput, type BattleInput } from "../../src/ui/battleInput";
import { LAST_BUILT_KEY } from "../../src/ui/bindings";
import { createCanvas, press } from "./support/pointerFixture";

const PLAYER = 0;
const ENEMY = 1;
const SIMILAR = [3, 7];

const unit = (id: number, owner = PLAYER): SelectedUnit => ({
  id,
  owner,
  armed: true,
  lifts: false,
  harvests: false,
});

const points: ScreenPoint[] = [
  { id: 3, sx: 130, sy: 80, owner: PLAYER },
  { id: 7, sx: 100, sy: 200, owner: PLAYER },
  { id: 9, sx: 110, sy: 205, owner: ENEMY },
  { id: 12, sx: 300, sy: 40, owner: PLAYER },
];

let alive: Map<number, SelectedUnit>;
let input: BattleInput;
let canvas: HTMLCanvasElement;
let lastBuilt: number | undefined;
const submit = vi.fn();
const focus = vi.fn();
const sameType = vi.fn();

function targetAt({ sx, sy }: { sx: number; sy: number }): ClickTarget | null {
  const hit = points.find((p) => Math.hypot(p.sx - sx, p.sy - sy) <= 5);
  if (!hit) return { kind: "ground", x: Math.floor(sx / 10), y: Math.floor(sy / 10) };
  return {
    kind: "entity",
    x: 0,
    y: 0,
    id: hit.id,
    owner: hit.owner,
    unitClass: "infantry",
    refinery: false,
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  sameType.mockReturnValue(SIMILAR);
  lastBuilt = undefined;
  alive = new Map([3, 7, 9, 12].map((id) => [id, unit(id, id === 9 ? ENEMY : PLAYER)]));
  canvas = createCanvas();
  input = bindBattleInput({
    player: PLAYER,
    canvas,
    cursor: { set: () => undefined },
    host: document.createElement("div"),
    unitPoints: () => points,
    lookup: (id) => alive.get(id),
    targetAt,
    submit,
    aids: { sameType, lastBuilt: () => lastBuilt, focus },
  });
});

afterEach(() => {
  input.dispose();
  document.body.replaceChildren();
});

function click(x: number, y: number, detail = 1): void {
  const at = (type: string): MouseEvent =>
    new MouseEvent(type, { bubbles: true, clientX: x + 10, clientY: y + 20, detail });
  canvas.dispatchEvent(at("mousedown"));
  window.dispatchEvent(at("mouseup"));
}

describe("double click selects the same type", () => {
  it("replaces the selection with the visible units of the clicked unit's type", () => {
    click(130, 80);
    click(130, 80, 2);
    expect(sameType).toHaveBeenCalledWith(3);
    expect(input.selection()).toEqual(SIMILAR);
  });

  it("adds to the selection with shift held", () => {
    click(300, 40);
    const at = (type: string): MouseEvent =>
      new MouseEvent(type, {
        bubbles: true,
        clientX: 140,
        clientY: 100,
        detail: 2,
        shiftKey: true,
      });
    canvas.dispatchEvent(at("mousedown"));
    window.dispatchEvent(at("mouseup"));
    expect(input.selection()).toEqual([3, 7, 12]);
  });

  it("does nothing on an enemy unit or empty ground", () => {
    click(100, 200);
    click(110, 205, 2);
    expect(sameType).not.toHaveBeenCalledWith(9);
    click(500, 500, 2);
    expect(sameType).not.toHaveBeenCalledWith(undefined);
  });
});

describe("control groups", () => {
  it("never stores a selected structure in a group", () => {
    input.dispose();
    const store = new SelectionStore();
    input = bindBattleInput({
      player: PLAYER,
      canvas,
      host: document.createElement("div"),
      unitPoints: () => points,
      lookup: (id) => alive.get(id),
      targetAt,
      submit,
      cursor: { set: () => undefined },
      selection: store,
      aids: { sameType, lastBuilt: () => lastBuilt, focus },
    });
    store.setStructure(40);
    press("Digit6", { ctrlKey: true });
    alive.set(40, unit(40));
    store.set([12]);
    press("Digit6", { shiftKey: true });
    expect(store.units).toEqual([12]);
  });

  it("assigns the selection on Ctrl+digit and recalls it on Shift+digit", () => {
    click(130, 80);
    press("Digit2", { ctrlKey: true });
    click(300, 40);
    expect(input.selection()).toEqual([12]);
    press("Digit2", { shiftKey: true });
    expect(input.selection()).toEqual([3]);
    expect(focus).not.toHaveBeenCalled();
  });

  it("centres on the group when the recall key is tapped twice", () => {
    click(130, 80);
    press("Digit4", { ctrlKey: true });
    press("Digit4", { shiftKey: true });
    press("Digit4", { shiftKey: true });
    expect(focus).toHaveBeenCalledWith([3]);
  });

  it("drops dead members on recall and keeps the selection when nothing is left", () => {
    click(130, 80);
    press("Digit5", { ctrlKey: true });
    click(300, 40);
    alive.delete(3);
    press("Digit5", { shiftKey: true });
    expect(input.selection()).toEqual([12]);
  });

  it("keeps the selection when recalling an empty slot", () => {
    click(300, 40);
    press("Digit9", { shiftKey: true });
    expect(input.selection()).toEqual([12]);
  });
});

describe("select last built", () => {
  it("selects the newest unit and centres on it", () => {
    lastBuilt = 12;
    press(LAST_BUILT_KEY);
    expect(input.selection()).toEqual([12]);
    expect(focus).toHaveBeenCalledWith([12]);
  });

  it("does nothing when nothing was built or the unit is gone", () => {
    click(130, 80);
    press(LAST_BUILT_KEY);
    lastBuilt = 55;
    press(LAST_BUILT_KEY);
    expect(input.selection()).toEqual([3]);
    expect(focus).not.toHaveBeenCalled();
  });
});

describe("ids the sim reuses", () => {
  function assignThree(): void {
    click(130, 80);
    press("Digit1", { ctrlKey: true });
    click(300, 40);
  }

  it("does not recall a new own unit that took a dead member's id", () => {
    assignThree();
    input.observe({ present: [7, 12], structures: [], died: [] });
    input.observe({ present: [3, 7, 12], structures: [], died: [] });
    press("Digit1", { shiftKey: true });
    expect(input.selection()).toEqual([12]);
  });

  it("does not recall an enemy unit that took a dead member's id", () => {
    assignThree();
    input.observe({ present: [7, 12], structures: [], died: [] });
    alive.set(3, unit(3, ENEMY));
    input.observe({ present: [7, 12], structures: [], died: [] });
    press("Digit1", { shiftKey: true });
    expect(input.selection()).toEqual([12]);
  });

  it("never recalls or centres on an enemy that holds a member's id, even before a snapshot says so", () => {
    assignThree();
    alive.set(3, unit(3, ENEMY));
    press("Digit1", { shiftKey: true });
    press("Digit1", { shiftKey: true });
    expect(input.selection()).toEqual([12]);
    expect(focus).not.toHaveBeenCalled();
  });

  it("does not select an enemy that took the last built unit's id", () => {
    lastBuilt = 12;
    alive.set(12, unit(12, ENEMY));
    press(LAST_BUILT_KEY);
    expect(input.selection()).toEqual([]);
    expect(focus).not.toHaveBeenCalled();
  });

  it("does not recall a member whose death and id reuse arrive in one snapshot", () => {
    assignThree();
    input.observe({ present: [3, 7, 12], structures: [], died: [3] });
    press("Digit1", { shiftKey: true });
    expect(input.selection()).toEqual([12]);
  });

  it("keeps members that are still present", () => {
    assignThree();
    input.observe({ present: [3, 7, 12], structures: [], died: [] });
    press("Digit1", { shiftKey: true });
    expect(input.selection()).toEqual([3]);
  });
});

describe("assigning an empty selection", () => {
  it("leaves the group as it was", () => {
    click(130, 80);
    press("Digit1", { ctrlKey: true });
    click(500, 500);
    press("Digit1", { ctrlKey: true });
    press("Digit1", { shiftKey: true });
    expect(input.selection()).toEqual([3]);
  });
});

describe("disposing", () => {
  it("stops the group keys and the last built key", () => {
    click(130, 80);
    press("Digit1", { ctrlKey: true });
    click(300, 40);
    lastBuilt = 3;
    input.dispose();
    press("Digit1", { shiftKey: true });
    press(LAST_BUILT_KEY);
    expect(focus).not.toHaveBeenCalled();
    expect(input.selection()).toEqual([12]);
  });
});

describe("with a shared selection store", () => {
  let store: SelectionStore;

  beforeEach(() => {
    input.dispose();
    store = new SelectionStore();
    input = bindBattleInput({
      player: PLAYER,
      canvas,
      cursor: { set: () => undefined },
      host: document.createElement("div"),
      unitPoints: () => points,
      lookup: (id) => alive.get(id),
      targetAt,
      submit,
      selection: store,
      aids: { sameType, lastBuilt: () => lastBuilt, focus },
    });
  });

  it("writes a recalled group into the store", () => {
    click(130, 80);
    press("Digit2", { ctrlKey: true });
    click(300, 40);
    press("Digit2", { shiftKey: true });
    expect(store.units).toEqual([3]);
  });

  it("writes a double click selection into the store", () => {
    click(130, 80);
    click(130, 80, 2);
    expect(store.units).toEqual(SIMILAR);
  });

  it("writes the last built unit into the store", () => {
    lastBuilt = 12;
    press(LAST_BUILT_KEY);
    expect(store.units).toEqual([12]);
  });

  it("assigns what the store holds", () => {
    store.set([12]);
    press("Digit2", { ctrlKey: true });
    store.set([]);
    press("Digit2", { shiftKey: true });
    expect(store.units).toEqual([12]);
  });

  it("drops a selected unit whose id was reused by an own unit in the same snapshot", () => {
    store.set([3, 7]);
    input.observe({ present: [3, 7, 12], structures: [], died: [3] });
    expect(store.units).toEqual([7]);
  });

  it("drops a selected unit that is no longer present, and keeps the rest", () => {
    store.set([3, 7]);
    input.observe({ present: [7, 12], structures: [], died: [] });
    expect(store.units).toEqual([7]);
  });

  it("leaves the store alone when nobody selected died", () => {
    store.set([3, 7]);
    input.observe({ present: [3, 7, 12], structures: [], died: [9] });
    expect(store.units).toEqual([3, 7]);
  });
});
