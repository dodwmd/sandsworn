// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  mountProductionMenu,
  type ProductionItemView,
  type ProductionMenu,
} from "../../src/ui/productionMenu";

let root: HTMLElement;
let menu: ProductionMenu;
const onQueue = vi.fn();

function item(overrides: Partial<ProductionItemView> = {}): ProductionItemView {
  return { id: "skiff", name: "Skiff", cost: 150, queued: 0, ...overrides };
}

const buttons = (): HTMLButtonElement[] => [...root.querySelectorAll("button")];

beforeEach(() => {
  root = document.createElement("div");
  document.body.append(root);
  onQueue.mockReset();
  menu = mountProductionMenu(root, onQueue, "Unit production");
});

afterEach(() => {
  menu.dispose();
  document.body.replaceChildren();
});

describe("production menu", () => {
  it("lists each unit with its name and cost as an enabled button", () => {
    menu.update([item(), item({ id: "grunt", name: "Grunt", cost: 90 })]);
    expect(buttons().map((b) => b.textContent)).toEqual(["Skiff (150)", "Grunt (90)"]);
    expect(buttons().every((b) => !b.disabled)).toBe(true);
  });

  it("flags more below when the listed rows overflow the panel", () => {
    const panel = root.querySelector("section");
    if (!panel) throw new Error("no panel");
    Object.defineProperty(panel, "scrollHeight", { value: 400 });
    Object.defineProperty(panel, "clientHeight", { value: 100 });
    menu.update([item()]);
    expect(panel.hasAttribute("data-more-below")).toBe(true);
  });

  it("stops following the panel scroll after dispose", () => {
    const panel = root.querySelector("section");
    if (!panel) throw new Error("no panel");
    Object.defineProperty(panel, "scrollHeight", { value: 400 });
    Object.defineProperty(panel, "clientHeight", { value: 100 });
    menu.dispose();
    panel.dispatchEvent(new Event("scroll"));
    expect(panel.hasAttribute("data-more-below")).toBe(false);
    menu = mountProductionMenu(root, onQueue, "Unit production");
  });

  it("emits the unit id when an enabled button is clicked", () => {
    menu.update([item(), item({ id: "grunt", name: "Grunt" })]);
    buttons()[1].click();
    expect(onQueue).toHaveBeenCalledExactlyOnceWith("grunt", 0, false);
  });

  it("tells the callback when the click held shift", () => {
    menu.update([item()]);
    buttons()[0].dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey: true }));
    expect(onQueue).toHaveBeenCalledExactlyOnceWith("skiff", 0, true);
  });

  it("disables a button and shows the reason when the item is unavailable", () => {
    menu.update([item({ reason: "Needs Barracks" })]);
    const [button] = buttons();
    expect(button.disabled).toBe(true);
    expect(button.textContent).toBe("Skiff (150)Needs Barracks");
    button.click();
    expect(onQueue).not.toHaveBeenCalled();
  });

  it("shows the queued count and progress only while copies are queued", () => {
    menu.update([item({ queued: 3, progress: 0.4 })]);
    const [button] = buttons();
    const status = button.querySelector<HTMLElement>(".ui-production-status");
    expect(button.textContent).toBe("Skiff (150)x3 40%");
    expect(status?.hidden).toBe(false);
    menu.update([item()]);
    expect(button.textContent).toBe("Skiff (150)");
    expect(status?.hidden).toBe(true);
  });

  it("rounds progress down so an unfinished item never reads 100%", () => {
    menu.update([item({ queued: 1, progress: 0.996 })]);
    expect(root.querySelector(".ui-production-status")?.textContent).toBe("x1 99%");
  });

  it("names each button for assistive tech with separators", () => {
    menu.update([
      item({ queued: 3, progress: 0.4 }),
      item({ id: "g", name: "Grunt", cost: 90, reason: "Needs Barracks" }),
    ]);
    expect(buttons().map((b) => b.getAttribute("aria-label"))).toEqual([
      "Skiff, 150 glint, 3 queued, 40%",
      "Grunt, 90 glint, Needs Barracks",
    ]);
  });

  it("stays hidden until the first update", () => {
    const section = root.querySelector<HTMLElement>(".ui-production");
    expect(section?.hidden).toBe(true);
    menu.update([item()]);
    expect(section?.hidden).toBe(false);
  });

  it("reuses a row between updates and drops units that leave the list", () => {
    menu.update([item(), item({ id: "grunt", name: "Grunt" })]);
    const first = buttons()[0];
    menu.update([item({ cost: 160 })]);
    expect(buttons()).toEqual([first]);
    expect(first.textContent).toBe("Skiff (160)");
  });

  it("writes nothing to the DOM when the same items repeat", () => {
    const items = [item({ queued: 1, progress: 0.5 }), item({ id: "g", reason: "Queue full" })];
    menu.update(items);
    const changes: MutationRecord[] = [];
    const observer = new MutationObserver((batch) => changes.push(...batch));
    observer.observe(root, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
    });
    menu.update(items);
    changes.push(...observer.takeRecords());
    expect(changes).toHaveLength(0);
  });

  it("is a labelled region, renders names as text, and leaves nothing after dispose", () => {
    menu.update([item({ name: "<b>x</b>" })]);
    expect(root.querySelector("section")?.getAttribute("aria-label")).toBe("Unit production");
    expect(root.querySelectorAll("b")).toHaveLength(0);
    menu.dispose();
    expect(root.children).toHaveLength(0);
  });
});
