// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  mountSelectionPanel,
  panelLines,
  STORM_WARNING,
  type SelectionPanel,
} from "../../src/ui/selectionPanel";
import { STORM_WARNING_TEXT, WORST_SELECTION } from "../smoke/worstSelection";

let root: HTMLElement;
let panel: SelectionPanel;

beforeEach(() => {
  root = document.createElement("div");
  document.body.append(root);
  panel = mountSelectionPanel(root);
});

afterEach(() => {
  panel.dispose();
  document.body.replaceChildren();
});

const section = (): HTMLElement | null => root.querySelector(".ui-selection");

describe("selection panel text", () => {
  it("is empty for no selection", () => {
    expect(panelLines({ count: 0, unit: undefined })).toEqual([]);
  });

  it("warns about the storm above the unit lines, for one unit or several", () => {
    const warning = "In the storm: find cover";
    expect(panelLines({ count: 3, unit: undefined, stormed: true })).toEqual([
      warning,
      "3 units selected",
    ]);
    expect(panelLines({ count: 3, unit: undefined, stormed: false })).toEqual(["3 units selected"]);
    expect(panelLines({ count: 0, unit: undefined, stormed: true })).toEqual([]);
  });

  it("is probed in the smoke layout with the real warning and the fullest unit panel", () => {
    expect(STORM_WARNING_TEXT).toBe(STORM_WARNING);
    const carrying = { name: "Harvester", hp: 100, maxHp: 100, order: "Returning cargo" } as const;
    const lines = panelLines({
      count: 1,
      stormed: true,
      unit: { ...carrying, cargo: { amount: 100, capacity: 100 } },
    });
    expect(WORST_SELECTION).toEqual(lines);
  });

  it("gives a count for several units", () => {
    expect(panelLines({ count: 3, unit: undefined })).toEqual(["3 units selected"]);
  });

  it("names a single unit with health and order", () => {
    const unit = { name: "Medium Tank", hp: 55, maxHp: 200, cargo: undefined, order: "Moving" };
    expect(panelLines({ count: 1, unit })).toEqual([
      "Medium Tank",
      "Health 55 / 200",
      "Order: Moving",
    ]);
  });

  it("lists cargo for a harvester", () => {
    const unit = {
      name: "Harvester",
      hp: 10,
      maxHp: 10,
      cargo: { amount: 30, capacity: 100 },
      order: "Idle",
    };
    expect(panelLines({ count: 1, unit })[2]).toBe("Cargo 30 / 100");
  });
});

describe("selection panel", () => {
  it("is hidden until something is selected", () => {
    expect(section()?.hidden).toBe(true);
  });

  it("shows the lines and hides again when emptied", () => {
    panel.update({ count: 4, unit: undefined });
    expect(section()?.hidden).toBe(false);
    expect(section()?.textContent).toBe("4 units selected");
    panel.update({ count: 0, unit: undefined });
    expect(section()?.hidden).toBe(true);
  });

  it("shrinks from the unit view back to one line for a group", () => {
    const unit = { name: "Tank", hp: 1, maxHp: 2, cargo: undefined, order: "Idle" };
    panel.update({ count: 1, unit });
    expect(root.querySelectorAll(".ui-selection-line")).toHaveLength(3);
    panel.update({ count: 2, unit: undefined });
    expect(root.querySelectorAll(".ui-selection-line")).toHaveLength(1);
  });

  it("is a labelled region", () => {
    expect(section()?.getAttribute("aria-label")).toBe("Selection");
  });

  it("removes itself on dispose", () => {
    panel.dispose();
    expect(section()).toBeNull();
  });
});
