// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  mountProductionMenu,
  type ProductionItemView,
  type ProductionMenu,
} from "../../src/ui/productionMenu";

let root: HTMLElement;
let menu: ProductionMenu;
const onPick = vi.fn();

function item(overrides: Partial<ProductionItemView> = {}): ProductionItemView {
  return { id: "power", name: "Power Plant", cost: 150, queued: 0, ...overrides };
}

const button = (): HTMLButtonElement => {
  const found = root.querySelector("button");
  if (!found) throw new Error("no button");
  return found;
};

beforeEach(() => {
  root = document.createElement("div");
  document.body.append(root);
  vi.resetAllMocks();
  menu = mountProductionMenu(root, onPick, "Structures");
});

afterEach(() => {
  menu.dispose();
  document.body.replaceChildren();
});

describe("structure flavour of the production menu", () => {
  it("labels the panel with the given name", () => {
    expect(root.querySelector("section")?.getAttribute("aria-label")).toBe("Structures");
  });

  it("shows a ready item as ready to place and keeps it enabled", () => {
    menu.update([item({ queued: 1, progress: 1, ready: true })]);
    expect(button().textContent).toBe("Power Plant (150)Ready: click to place");
    expect(button().disabled).toBe(false);
    expect(button().getAttribute("aria-label")).toContain("ready to place");
    button().click();
    expect(onPick).toHaveBeenCalledExactlyOnceWith("power", 0, false);
  });

  it("does not claim ready for an item still building", () => {
    menu.update([item({ queued: 1, progress: 0.3, ready: false })]);
    expect(button().textContent).toBe("Power Plant (150)x1 30%");
    expect(button().getAttribute("aria-label")).not.toContain("ready");
  });

  it("describes power draw and output in the tooltip", () => {
    menu.update([item({ power: 100 })]);
    expect(button().title).toBe("Power +100");
    menu.update([item({ power: 3 })]);
    expect(button().title).toBe("Power +3");
    menu.update([item({ power: -30 })]);
    expect(button().title).toBe("Power -30");
    menu.update([item({ power: 0 })]);
    expect(button().title).toBe("Power 0");
    menu.update([item()]);
    expect(button().title).toBe("");
  });
});
