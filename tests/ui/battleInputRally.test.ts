// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bindBattleInput, type BattleInput } from "../../src/ui/battleInput";
import { SelectionStore } from "../../src/ui/selectionStore";
import { createCanvas, mouse } from "./support/pointerFixture";

const STRUCTURE_ID = 9;
let input: BattleInput | undefined;
let canvas: HTMLCanvasElement;
const submit = vi.fn();
const setRally = vi.fn();

function bind(store: SelectionStore): void {
  canvas = createCanvas();
  input = bindBattleInput({
    player: 0,
    canvas,
    host: document.body,
    unitPoints: () => [],
    lookup: (id) => ({ id, owner: 0, armed: true, lifts: false, harvests: false }),
    targetAt: () => ({ kind: "ground", x: 4, y: 6 }),
    submit,
    cursor: { set: () => undefined },
    selection: store,
    setRally,
  });
}

const rightClick = (): void => {
  mouse(canvas, "contextmenu", [5, 5], { button: 2 });
};

beforeEach(() => {
  submit.mockReset();
  setRally.mockReset();
});

afterEach(() => {
  input?.dispose();
  document.body.replaceChildren();
});

describe("right click through the battle input", () => {
  it("sets the rally of a selected structure and posts no unit order", () => {
    const store = new SelectionStore();
    store.setStructure(STRUCTURE_ID);
    bind(store);
    rightClick();
    expect(setRally).toHaveBeenCalledExactlyOnceWith(STRUCTURE_ID, { x: 4, y: 6 });
    expect(submit).not.toHaveBeenCalled();
  });

  it("still moves selected units and sets no rally", () => {
    const store = new SelectionStore();
    store.set([3]);
    bind(store);
    rightClick();
    expect(submit).toHaveBeenCalledExactlyOnceWith([{ type: "move", unitIds: [3], x: 4, y: 6 }]);
    expect(setRally).not.toHaveBeenCalled();
  });

  it("posts nothing for a structure when no rally port is bound", () => {
    const store = new SelectionStore();
    store.setStructure(STRUCTURE_ID);
    canvas = createCanvas();
    input = bindBattleInput({
      player: 0,
      canvas,
      host: document.body,
      unitPoints: () => [],
      lookup: () => undefined,
      targetAt: () => ({ kind: "ground", x: 4, y: 6 }),
      submit,
      cursor: { set: () => undefined },
      selection: store,
    });
    rightClick();
    expect(submit).not.toHaveBeenCalled();
  });
});
