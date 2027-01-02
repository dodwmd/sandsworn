// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSlotReserve, type SlotReserve } from "../../src/ui/slotReserve";

let slot: HTMLElement;
let panel: HTMLElement;
let reserve: SlotReserve;

beforeEach(() => {
  slot = document.createElement("div");
  panel = document.createElement("section");
  slot.append(panel);
  document.body.append(slot);
  reserve = createSlotReserve(slot, panel);
});

afterEach(() => {
  reserve.dispose();
  document.body.replaceChildren();
});

const holding = (): boolean => slot.hasAttribute("data-hold");
const move = (x: number, y: number): void => {
  window.dispatchEvent(new MouseEvent("pointermove", { clientX: x, clientY: y }));
};

describe("slot reserve", () => {
  it("lets go at once when the pointer left the panel before it closed", () => {
    reserve.show(2, 5);
    panel.dispatchEvent(new Event("pointerenter"));
    panel.dispatchEvent(new Event("pointerleave"));
    reserve.close();
    expect(holding()).toBe(false);
    expect(slot.style.getPropertyValue("--slot-units")).toBe("");
  });

  it("keeps holding while the pointer moves inside the slot", () => {
    vi.spyOn(slot, "getBoundingClientRect").mockReturnValue(new DOMRect(10, 10, 100, 100));
    reserve.show(2, 5);
    panel.dispatchEvent(new Event("pointerenter"));
    reserve.close();
    move(50, 50);
    expect(holding()).toBe(true);
    move(5, 50);
    expect(holding()).toBe(false);
    expect(slot.style.getPropertyValue("--slot-queue")).toBe("");
  });

  it("stops listening for moves once disposed", () => {
    vi.spyOn(slot, "getBoundingClientRect").mockReturnValue(new DOMRect(10, 10, 100, 100));
    reserve.show(1, 5);
    panel.dispatchEvent(new Event("pointerenter"));
    reserve.close();
    reserve.dispose();
    expect(holding()).toBe(false);
    move(500, 500);
    expect(holding()).toBe(false);
  });

  it("stops a finished hold from reacting to later moves", () => {
    vi.spyOn(slot, "getBoundingClientRect").mockReturnValue(new DOMRect(10, 10, 100, 100));
    reserve.show(1, 5);
    panel.dispatchEvent(new Event("pointerenter"));
    reserve.close();
    reserve.show(3, 4);
    move(500, 500);
    expect(slot.style.getPropertyValue("--slot-units")).toBe("3");
    expect(slot.style.getPropertyValue("--slot-queue")).toBe("4");
  });

  it("lets go when the pointer leaves the slot above, below or to the right of it", () => {
    vi.spyOn(slot, "getBoundingClientRect").mockReturnValue(new DOMRect(10, 10, 100, 100));
    reserve.show(1, 5);
    panel.dispatchEvent(new Event("pointerenter"));
    reserve.close();
    move(50, 200);
    expect(holding()).toBe(false);
    reserve.show(1, 5);
    panel.dispatchEvent(new Event("pointerenter"));
    reserve.close();
    move(50, 5);
    expect(holding()).toBe(false);
    reserve.show(1, 5);
    panel.dispatchEvent(new Event("pointerenter"));
    reserve.close();
    move(200, 50);
    expect(holding()).toBe(false);
  });

  it("forgets that the pointer was over the panel once the hold ends", () => {
    vi.spyOn(slot, "getBoundingClientRect").mockReturnValue(new DOMRect(10, 10, 100, 100));
    reserve.show(1, 5);
    panel.dispatchEvent(new Event("pointerenter"));
    reserve.close();
    move(500, 500);
    reserve.show(1, 5);
    reserve.close();
    expect(holding()).toBe(false);
  });

  it("listens for moves once however often it is closed", () => {
    const listen = vi.spyOn(window, "addEventListener");
    reserve.show(1, 5);
    panel.dispatchEvent(new Event("pointerenter"));
    reserve.close();
    reserve.close();
    expect(listen.mock.calls.filter(([type]) => type === "pointermove")).toHaveLength(1);
  });

  it("ignores the pointer entering the panel after it is disposed", () => {
    reserve.show(1, 5);
    reserve.dispose();
    panel.dispatchEvent(new Event("pointerenter"));
    reserve.close();
    expect(holding()).toBe(false);
  });
});
