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

function bind(store: SelectionStore, isStructure: (id: number) => boolean): void {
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
    isStructure,
  });
}

const rightClick = (): void => {
  mouse(canvas, "contextmenu", [5, 5], { button: 2 });
};

describe("pruning the selection when ordering", () => {
  it("drops ids that no longer resolve to a unit", () => {
    const store = new SelectionStore();
    store.set([9]);
    bind(store, () => false);
    rightClick();
    expect(store.current).toEqual([]);
  });

  it("keeps a selected structure that is not a unit", () => {
    const store = new SelectionStore();
    store.set([9]);
    bind(store, (id) => id === 9);
    rightClick();
    expect(store.current).toEqual([9]);
  });
});
