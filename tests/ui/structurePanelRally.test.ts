// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  mountStructurePanel,
  structureLines,
  type StructurePanel,
  type StructurePanelView,
} from "../../src/ui/structurePanel";

const producer: StructurePanelView = {
  name: "Barracks",
  hp: 120,
  maxHp: 300,
  units: [],
  queue: [],
  refund: 75,
  canRally: true,
};

let root: HTMLElement;
let panel: StructurePanel;
const onSell = vi.fn();
const onClearRally = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  root = document.createElement("div");
  document.body.append(root);
  panel = mountStructurePanel(root, { onSell, onQueue: vi.fn(), onCancel: vi.fn(), onClearRally });
});

afterEach(() => {
  panel.dispose();
  document.body.replaceChildren();
});

const clearButton = (): HTMLButtonElement | null =>
  root.querySelector<HTMLButtonElement>(".ui-structure-rally-clear");

describe("rally lines", () => {
  it("shows the cell when a rally is set", () => {
    expect(structureLines({ ...producer, rally: { x: 12, y: 9 } })).toEqual([
      "Barracks",
      "Health 120 / 300",
      "Rally: 12,9",
    ]);
  });

  it("says there is no rally while none is set", () => {
    expect(structureLines(producer)).toEqual(["Barracks", "Health 120 / 300", "No rally"]);
  });

  it("says nothing about rallies for a structure that trains nothing", () => {
    expect(structureLines({ ...producer, canRally: false })).toEqual([
      "Barracks",
      "Health 120 / 300",
    ]);
  });
});

describe("clear rally button", () => {
  it("shows only while a rally is set and calls back when clicked", () => {
    panel.update({ ...producer, rally: { x: 1, y: 2 } });
    expect(clearButton()?.hidden).toBe(false);
    expect(clearButton()?.textContent).toBe("Clear rally");
    clearButton()?.click();
    expect(onClearRally).toHaveBeenCalledOnce();
    expect(onSell).not.toHaveBeenCalled();
  });

  it("is hidden with no rally and for structures that train nothing", () => {
    panel.update(producer);
    expect(clearButton()?.hidden).toBe(true);
    panel.update({ ...producer, canRally: false, rally: { x: 1, y: 2 } });
    expect(clearButton()?.hidden).toBe(true);
  });

  it("stops answering clicks once disposed", () => {
    panel.update({ ...producer, rally: { x: 1, y: 2 } });
    const kept = clearButton();
    panel.dispose();
    kept?.click();
    expect(onClearRally).not.toHaveBeenCalled();
  });
});
