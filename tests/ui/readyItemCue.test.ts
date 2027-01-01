// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  mountProductionMenu,
  type ProductionItemView,
  type ProductionMenu,
} from "../../src/ui/productionMenu";

let root: HTMLElement;
let menu: ProductionMenu;

function item(id: string, overrides: Partial<ProductionItemView> = {}): ProductionItemView {
  return { id, name: id, cost: 100, queued: 0, ...overrides };
}

const buttons = (): HTMLButtonElement[] => [...root.querySelectorAll("button")];

beforeEach(() => {
  root = document.createElement("div");
  document.body.append(root);
  menu = mountProductionMenu(root, vi.fn(), "Structures");
});

afterEach(() => {
  menu.dispose();
  document.body.replaceChildren();
});

describe("ready cue on a build list item", () => {
  it("marks only a ready item so it can pulse", () => {
    menu.update([item("a", { queued: 1, ready: true }), item("b", { queued: 1, ready: false })]);
    const [a, b] = buttons();
    expect(a.classList.contains("ui-production-ready")).toBe(true);
    expect(b.classList.contains("ui-production-ready")).toBe(false);
  });

  it("drops the mark once the item is placed", () => {
    menu.update([item("a", { queued: 1, ready: true })]);
    menu.update([item("a")]);
    expect(buttons()[0].classList.contains("ui-production-ready")).toBe(false);
  });
});

describe("focusing the list from the keyboard", () => {
  it("focuses the first enabled item", () => {
    menu.update([item("a", { reason: "Queue full" }), item("b"), item("c")]);
    menu.focusNext();
    expect(document.activeElement).toBe(buttons()[1]);
  });

  it("prefers a ready item", () => {
    menu.update([item("a"), item("b", { queued: 1, ready: true })]);
    menu.focusNext();
    expect(document.activeElement).toBe(buttons()[1]);
  });

  it("moves to the next enabled item and wraps around", () => {
    menu.update([item("a"), item("b", { reason: "Not enough glint" }), item("c")]);
    menu.focusNext();
    expect(document.activeElement).toBe(buttons()[0]);
    menu.focusNext();
    expect(document.activeElement).toBe(buttons()[2]);
    menu.focusNext();
    expect(document.activeElement).toBe(buttons()[0]);
  });

  it("does nothing when no item can be picked", () => {
    menu.update([item("a", { reason: "Queue full" })]);
    menu.focusNext();
    expect(document.activeElement).toBe(document.body);
  });
});

describe("arrow keys on a focused list item", () => {
  it.each(["ArrowUp", "ArrowDown"])(
    "%s does not scroll the list but still reaches the window",
    (code) => {
      menu.update([item("a"), item("b")]);
      const reached = vi.fn();
      window.addEventListener("keydown", reached, { once: true });
      const event = new KeyboardEvent("keydown", {
        code,
        bubbles: true,
        cancelable: true,
      });
      buttons()[0].dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
      expect(reached).toHaveBeenCalledTimes(1);
    },
  );

  it("leave other keys alone", () => {
    menu.update([item("a")]);
    const event = new KeyboardEvent("keydown", { code: "KeyW", bubbles: true, cancelable: true });
    buttons()[0].dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });
});
