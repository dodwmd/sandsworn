// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  mountStructurePanel,
  type StructurePanel,
  type StructurePanelView,
} from "../../src/ui/structurePanel";

const view: StructurePanelView = {
  name: "Power Plant",
  hp: 120,
  maxHp: 300,
  units: [],
  queue: [],
  queueLimit: 5,
  refund: 75,
  repair: "off",
};

let root: HTMLElement;
let panel: StructurePanel;
const onRepair = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  root = document.createElement("div");
  document.body.append(root);
  panel = mountStructurePanel(root, {
    onSell: vi.fn(),
    onRepair,
    onQueue: vi.fn(),
    onCancel: vi.fn(),
    onClearRally: vi.fn(),
  });
});

afterEach(() => {
  panel.dispose();
  document.body.replaceChildren();
});

const button = (): HTMLButtonElement => {
  const found = root.querySelector<HTMLButtonElement>(".ui-structure-repair");
  if (!found) throw new Error("no repair button");
  return found;
};

describe("the Repair button", () => {
  it.each([
    ["off", "Repair: off"],
    ["on", "Repair: on"],
    ["paused", "Repair: paused"],
    ["full", "Repair: full health"],
  ] as const)("shows %s as %s", (repair, text) => {
    panel.update({ ...view, repair });
    expect(button().textContent).toBe(text);
  });

  it("is disabled only at full health and reports its state to assistive tech", () => {
    panel.update({ ...view, repair: "full" });
    expect(button().disabled).toBe(true);
    panel.update({ ...view, repair: "on" });
    expect(button().disabled).toBe(false);
    expect(button().getAttribute("aria-pressed")).toBe("true");
    panel.update({ ...view, repair: "paused" });
    expect(button().getAttribute("aria-pressed")).toBe("true");
    panel.update({ ...view, repair: "off" });
    expect(button().getAttribute("aria-pressed")).toBe("false");
  });

  it("keeps every label on one line and gives the reason for a pause as a tooltip", () => {
    const labels = (["off", "on", "paused", "full"] as const).map((repair) => {
      panel.update({ ...view, repair });
      return { text: button().textContent, title: button().title };
    });
    expect(labels.every(({ text }) => !text.includes("\n") && text.length <= 20)).toBe(true);
    expect(labels[2].title).toBe("Not enough glint to pay for the repair");
    expect(labels[3].title).toBe("Already at full health");
    expect(labels[0].title).toBe("Repair this structure for glint");
    expect(labels[1].title).toBe("Repairing; click to stop");
  });

  it("asks to toggle repair when clicked", () => {
    panel.update(view);
    button().click();
    expect(onRepair).toHaveBeenCalledTimes(1);
  });
});
