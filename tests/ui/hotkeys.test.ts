// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { bindHotkeys } from "../../src/ui/hotkeys";
import { press } from "./support/pointerFixture";

let dispose: () => void = () => undefined;
const stop = vi.fn();

afterEach(() => {
  dispose();
  vi.resetAllMocks();
  document.body.replaceChildren();
});

function bind(): void {
  dispose = bindHotkeys(window, new Map([["KeyX", stop]]));
}

describe("hotkeys", () => {
  it("runs the handler bound to the key code", () => {
    bind();
    press("KeyX");
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it("ignores unbound keys, including S", () => {
    bind();
    press("KeyS");
    press("KeyW");
    expect(stop).not.toHaveBeenCalled();
  });

  it("ignores key repeat and modified presses", () => {
    bind();
    press("KeyX", { repeat: true });
    press("KeyX", { ctrlKey: true });
    press("KeyX", { metaKey: true });
    press("KeyX", { altKey: true });
    expect(stop).not.toHaveBeenCalled();
  });

  it("ignores presses typed into form fields", () => {
    bind();
    const input = document.createElement("input");
    document.body.append(input);
    input.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyX", bubbles: true }));
    expect(stop).not.toHaveBeenCalled();
  });

  it("ignores presses typed into a text area", () => {
    bind();
    const area = document.createElement("textarea");
    document.body.append(area);
    area.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyX", bubbles: true }));
    expect(stop).not.toHaveBeenCalled();
  });

  it("stops listening after dispose", () => {
    bind();
    dispose();
    press("KeyX");
    expect(stop).not.toHaveBeenCalled();
  });
});
