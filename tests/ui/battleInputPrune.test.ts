// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { bindBattleInput, type BattleInput } from "../../src/ui/battleInput";
import { SelectionStore } from "../../src/ui/selectionStore";
import { createCanvas, mouse } from "./support/pointerFixture";

let input: BattleInput | undefined;
let canvas: HTMLCanvasElement;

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
    lookup: () => undefined,
    targetAt: () => ({ kind: "ground", x: 1, y: 1 }),
    submit: () => undefined,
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
    expect(store.current).toEqual([]);
  });

  it("keeps a selected structure that is not a unit", () => {
    const store = new SelectionStore();
    store.setStructure(9);
    bind(store);
    rightClick();
    expect(store.current).toEqual([9]);
    expect(store.isStructure).toBe(true);
  });
});
