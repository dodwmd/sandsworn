// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bindGroupKeys } from "../../src/ui/groupKeys";
import { press } from "./support/pointerFixture";

const assign = vi.fn();
const recall = vi.fn();
let clock = 0;
let dispose: () => void;

beforeEach(() => {
  vi.resetAllMocks();
  clock = 1000;
  dispose = bindGroupKeys(window, { assign, recall }, () => clock);
});

afterEach(() => {
  dispose();
  document.body.replaceChildren();
});

describe("group keys", () => {
  it("assigns on Ctrl and a digit, and stops the browser acting on it", () => {
    const event = press("Digit3", { ctrlKey: true });
    expect(assign).toHaveBeenCalledWith(3);
    expect(recall).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(true);
  });

  it("recalls on Shift and a digit", () => {
    press("Digit7", { shiftKey: true });
    expect(recall).toHaveBeenCalledWith(7, false);
    expect(assign).not.toHaveBeenCalled();
  });

  it("flags a second recall of the same slot inside the double tap window", () => {
    press("Digit2", { shiftKey: true });
    clock += 200;
    press("Digit2", { shiftKey: true });
    expect(recall).toHaveBeenLastCalledWith(2, true);
  });

  it("flags a second recall exactly 400 ms after the first, not 401", () => {
    press("Digit2", { shiftKey: true });
    clock += 400;
    press("Digit2", { shiftKey: true });
    expect(recall).toHaveBeenLastCalledWith(2, true);
    clock += 401;
    press("Digit2", { shiftKey: true });
    expect(recall).toHaveBeenLastCalledWith(2, false);
  });

  it("treats Ctrl and Shift held together as neither assign nor recall", () => {
    press("Digit3", { ctrlKey: true, shiftKey: true });
    expect(assign).not.toHaveBeenCalled();
    expect(recall).not.toHaveBeenCalled();
  });

  it("does not flag a slow second recall or a different slot", () => {
    press("Digit2", { shiftKey: true });
    clock += 900;
    press("Digit2", { shiftKey: true });
    expect(recall).toHaveBeenLastCalledWith(2, false);
    clock += 100;
    press("Digit4", { shiftKey: true });
    expect(recall).toHaveBeenLastCalledWith(4, false);
  });

  it("leaves plain digits alone, so they stay free for other commands", () => {
    const event = press("Digit1");
    expect(assign).not.toHaveBeenCalled();
    expect(recall).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });

  it("ignores Digit0, held keys and typing in a field", () => {
    press("Digit0", { ctrlKey: true });
    press("Digit1", { ctrlKey: true, repeat: true });
    const field = document.createElement("input");
    document.body.append(field);
    field.dispatchEvent(
      new KeyboardEvent("keydown", { code: "Digit1", ctrlKey: true, bubbles: true }),
    );
    expect(assign).not.toHaveBeenCalled();
  });

  it("stops listening after dispose", () => {
    dispose();
    press("Digit1", { ctrlKey: true });
    expect(assign).not.toHaveBeenCalled();
  });
});
