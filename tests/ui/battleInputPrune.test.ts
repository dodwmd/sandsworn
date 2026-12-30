// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bindBattleInput, type BattleInput } from "../../src/ui/battleInput";
import { SelectionStore } from "../../src/ui/selectionStore";
import { createCanvas, mouse, press } from "./support/pointerFixture";

let input: BattleInput | undefined;
let canvas: HTMLCanvasElement;
let resolveNine = false;
const submit = vi.fn();

beforeEach(() => {
  resolveNine = false;
  submit.mockReset();
});

afterEach(() => {
  input?.dispose();
  document.body.replaceChildren();
});

function bind(store: SelectionStore): void {
  canvas = createCanvas();
  input = bindBattleInput({
    player: 0,
    canvas,
    host: document.body,
    unitPoints: () => [],
    lookup: (id) =>
      id === 9 && resolveNine
        ? { id, owner: 0, armed: true, lifts: false, harvests: false }
        : undefined,
    targetAt: () => ({ kind: "ground", x: 1, y: 1 }),
    submit,
    cursor: { set: () => undefined },
    selection: store,
  });
}

const rightClick = (): void => {
  mouse(canvas, "contextmenu", [5, 5], { button: 2 });
};

describe("pruning the selection when ordering", () => {
  it("drops ids that no longer resolve to a unit", () => {
    const store = new SelectionStore();
    store.set([9]);
    bind(store);
    rightClick();
    expect(store.units).toEqual([]);
  });

  it("keeps a selected structure and orders nothing for it", () => {
    const store = new SelectionStore();
    store.setStructure(9);
    bind(store);
    rightClick();
    press("KeyX");
    expect(store.structure).toBe(9);
    expect(store.units).toEqual([]);
    expect(submit).not.toHaveBeenCalled();
  });

  it("never orders a unit that takes a selected structure's id", () => {
    const store = new SelectionStore();
    store.setStructure(9);
    resolveNine = true;
    bind(store);
    rightClick();
    press("KeyX");
    expect(submit).not.toHaveBeenCalled();
  });
});
