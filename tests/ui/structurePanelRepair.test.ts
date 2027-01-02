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
    ["paused", "Repair: paused, not enough glint"],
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

  it("asks to toggle repair when clicked", () => {
    panel.update(view);
    button().click();
    expect(onRepair).toHaveBeenCalledTimes(1);
  });
});
