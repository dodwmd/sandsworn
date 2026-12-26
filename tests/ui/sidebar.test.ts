// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { showResult } from "../../src/ui/result";
import { createSidebar, type SidebarModel } from "../../src/ui/sidebar";

let root: HTMLElement;

beforeEach(() => {
  root = document.createElement("div");
});

function model(overrides: Partial<SidebarModel> = {}): SidebarModel {
  return {
    credits: 500,
    powerProduced: 100,
    powerUsed: 40,
    items: [
      { id: "tank", name: "Tank", cost: 300, enabled: true },
      { id: "wall", name: "<i>Wall</i>", cost: 50, enabled: false, progress: 0.25 },
    ],
    ...overrides,
  };
}

function itemButtons(): HTMLButtonElement[] {
  return [...root.querySelectorAll<HTMLButtonElement>(".ui-sidebar-item")];
}

describe("sidebar", () => {
  it("renders credits, power and items", () => {
    const sidebar = createSidebar(root);
    sidebar.update(model());
    expect(root.textContent).toContain("500");
    expect(root.textContent).toContain("40 / 100");
    expect(itemButtons()).toHaveLength(2);
    expect(itemButtons()[1].textContent).toContain("<i>Wall</i>");
    expect(root.querySelectorAll("i")).toHaveLength(0);
  });

  it("shows queue progress", () => {
    const sidebar = createSidebar(root);
    sidebar.update(model());
    const bar = root.querySelector<HTMLElement>(".ui-sidebar-progress");
    expect(bar?.style.width).toBe("25%");
  });

  it("re-renders on each update", () => {
    const sidebar = createSidebar(root);
    sidebar.update(model());
    sidebar.update(model({ credits: 7, items: [] }));
    expect(root.textContent).toContain("7");
    expect(itemButtons()).toHaveLength(0);
  });

  it("fires onBuild with the item id", () => {
    const sidebar = createSidebar(root);
    const onBuild = vi.fn();
    sidebar.onBuild(onBuild);
    sidebar.update(model());
    itemButtons()[0].click();
    expect(onBuild).toHaveBeenCalledWith("tank");
  });

  it("does not fire onBuild for a disabled item", () => {
    const sidebar = createSidebar(root);
    const onBuild = vi.fn();
    sidebar.onBuild(onBuild);
    sidebar.update(model());
    itemButtons()[1].click();
    expect(onBuild).not.toHaveBeenCalled();
  });

  it("marks low power only when used exceeds produced", () => {
    const sidebar = createSidebar(root);
    sidebar.update(model({ powerUsed: 100 }));
    expect(root.querySelector(".ui-low-power")).toBeNull();
    sidebar.update(model({ powerUsed: 101 }));
    expect(root.querySelector(".ui-low-power")).not.toBeNull();
  });

  it("removes itself on dispose", () => {
    const sidebar = createSidebar(root);
    sidebar.update(model());
    sidebar.dispose();
    expect(root.children).toHaveLength(0);
  });
});

describe("result", () => {
  it("shows victory with a restart button", () => {
    const onRestart = vi.fn();
    showResult(root, "victory", onRestart);
    expect(root.textContent).toContain("Victory");
    root.querySelector("button")?.click();
    expect(onRestart).toHaveBeenCalledOnce();
  });

  it("shows defeat", () => {
    showResult(root, "defeat", vi.fn());
    expect(root.textContent).toContain("Defeat");
  });

  it("disposes", () => {
    showResult(root, "defeat", vi.fn())();
    expect(root.children).toHaveLength(0);
  });
});
