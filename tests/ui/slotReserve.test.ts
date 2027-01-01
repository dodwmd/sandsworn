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
});
