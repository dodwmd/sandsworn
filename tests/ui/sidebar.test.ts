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
    supplies: 500,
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
  it("renders supplies, power and items", () => {
    const sidebar = createSidebar(root);
    sidebar.update(model());
    expect(root.textContent).toContain("Supplies 500");
    expect(root.textContent).toContain("40 / 100");
    expect(itemButtons()).toHaveLength(2);
    expect(itemButtons()[1].textContent).toContain("<i>Wall</i>");
    expect(root.querySelectorAll("i")).toHaveLength(0);
  });

  it("shows queue progress", () => {
    const sidebar = createSidebar(root);
    sidebar.update(model());
    const bar = itemButtons()[1].querySelector<HTMLProgressElement>("progress");
    expect(bar?.value).toBe(0.25);
    expect(bar?.max).toBe(1);
  });

  it("clamps progress to 0..1", () => {
    const sidebar = createSidebar(root);
    const withProgress = (progress: number): SidebarModel =>
      model({ items: [{ id: "a", name: "A", cost: 1, enabled: true, progress }] });
    sidebar.update(withProgress(-3));
    expect(root.querySelector<HTMLProgressElement>("progress")?.value).toBe(0);
    sidebar.update(withProgress(7));
    expect(root.querySelector<HTMLProgressElement>("progress")?.value).toBe(1);
  });

  it("hides the progress bar when nothing is queued", () => {
    const sidebar = createSidebar(root);
    sidebar.update(model());
    expect(root.querySelector<HTMLProgressElement>("progress")?.hidden).toBe(true);
  });

  it("reuses nodes and keeps focus across updates", () => {
    document.body.append(root);
    const sidebar = createSidebar(root);
    const onBuild = vi.fn();
    sidebar.onBuild(onBuild);
    sidebar.update(model());
    const tank = itemButtons()[0];
    tank.focus();
    sidebar.update(
      model({ items: [{ id: "tank", name: "Tank", cost: 300, enabled: true, progress: 0.5 }] }),
    );
    expect(itemButtons()[0]).toBe(tank);
    expect(tank.isConnected).toBe(true);
    expect(document.activeElement).toBe(tank);
    expect(tank.querySelector<HTMLProgressElement>("progress")?.value).toBe(0.5);
    tank.click();
    expect(onBuild).toHaveBeenCalledWith("tank");
    root.remove();
  });

  it("reorders existing items reusing the same nodes", () => {
    document.body.append(root);
    const sidebar = createSidebar(root);
    const item = (id: string): SidebarModel["items"][number] => ({
      id,
      name: id,
      cost: 1,
      enabled: true,
    });
    sidebar.update(model({ items: [item("a"), item("b")] }));
    const [a, b] = itemButtons();
    sidebar.update(model({ items: [item("b"), item("a")] }));
    expect(itemButtons()[0]).toBe(b);
    expect(itemButtons()[1]).toBe(a);
    root.remove();
  });

  it("adds and removes only changed items", () => {
    const sidebar = createSidebar(root);
    sidebar.update(model());
    const wall = itemButtons()[1];
    sidebar.update(model({ items: [{ id: "wall", name: "Wall", cost: 50, enabled: true }] }));
    expect(itemButtons()).toEqual([wall]);
    expect(wall.disabled).toBe(false);
  });

  it("re-renders on each update", () => {
    const sidebar = createSidebar(root);
    sidebar.update(model());
    sidebar.update(model({ supplies: 7, items: [] }));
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
    expect(itemButtons()[1].disabled).toBe(true);
    expect(itemButtons()[0].disabled).toBe(false);
    itemButtons()[1].click();
    expect(onBuild).not.toHaveBeenCalled();
  });

  it("marks low power only when used exceeds produced", () => {
    const sidebar = createSidebar(root);
    sidebar.update(model({ powerUsed: 100 }));
    expect(root.querySelector(".ui-low-power")).toBeNull();
    expect(root.textContent).not.toContain("(low)");
    sidebar.update(model({ powerUsed: 101 }));
    expect(root.querySelector(".ui-low-power")).not.toBeNull();
    expect(root.textContent).toContain("Power 101 / 100 (low)");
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
