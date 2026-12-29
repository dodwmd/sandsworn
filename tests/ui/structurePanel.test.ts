// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  mountStructurePanel,
  structureLines,
  type StructurePanel,
  type StructurePanelView,
} from "../../src/ui/structurePanel";

const view: StructurePanelView = {
  name: "Barracks",
  hp: 120,
  maxHp: 300,
  queue: [],
  refund: 75,
};

let root: HTMLElement;
let panel: StructurePanel;
const onSell = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  root = document.createElement("div");
  document.body.append(root);
  panel = mountStructurePanel(root, onSell);
});

afterEach(() => {
  panel.dispose();
  document.body.replaceChildren();
});

const section = (): HTMLElement | null => root.querySelector(".ui-structure");
const sellButton = (): HTMLButtonElement | null =>
  root.querySelector<HTMLButtonElement>(".ui-structure button");

describe("structure lines", () => {
  it("names the structure and its health", () => {
    expect(structureLines(view)).toEqual(["Barracks", "Health 120 / 300"]);
  });

  it("lists what a producer is building", () => {
    const lines = structureLines({ ...view, queue: ["Trooper 40%", "Trooper ready"] });
    expect(lines.slice(2)).toEqual(["Building: Trooper 40%", "Building: Trooper ready"]);
  });
});

describe("structure panel", () => {
  it("is hidden until a structure is selected", () => {
    expect(section()?.hidden).toBe(true);
  });

  it("shows the lines and the refund on the sell button", () => {
    panel.update(view);
    expect(section()?.hidden).toBe(false);
    expect(section()?.textContent).toContain("Barracks");
    expect(sellButton()?.textContent).toBe("Sell: +75 glint");
  });

  it("calls back when the sell button is clicked", () => {
    panel.update(view);
    sellButton()?.click();
    expect(onSell).toHaveBeenCalledOnce();
  });

  it("hides again when the selection is gone", () => {
    panel.update(view);
    panel.update(undefined);
    expect(section()?.hidden).toBe(true);
  });

  it("follows a changed refund", () => {
    panel.update(view);
    panel.update({ ...view, refund: 10 });
    expect(sellButton()?.textContent).toBe("Sell: +10 glint");
  });
});
