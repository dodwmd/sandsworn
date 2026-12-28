// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { bindHotkeys, bindTypedKeys } from "../../src/ui/hotkeys";
import { press, typeKey } from "./support/pointerFixture";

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

describe("bindTypedKeys", () => {
  const handler = vi.fn();

  function bindTyped(): void {
    dispose = bindTypedKeys(
      window,
      new Map([
        ["H", handler],
        ["?", handler],
      ]),
    );
  }

  it("matches the typed character whatever the layout code, in either case", () => {
    bindTyped();
    typeKey("?", "Minus", { shiftKey: true });
    typeKey("h", "KeyZ");
    typeKey("H", "KeyH", { shiftKey: true });
    expect(handler).toHaveBeenCalledTimes(3);
  });

  it("prevents the default action of handled keys only", () => {
    bindTyped();
    expect(typeKey("?", "Slash").defaultPrevented).toBe(true);
    expect(typeKey("x", "KeyX").defaultPrevented).toBe(false);
  });

  it("ignores repeats, modifiers, form fields and disposed listeners", () => {
    bindTyped();
    typeKey("h", "KeyH", { repeat: true });
    typeKey("h", "KeyH", { ctrlKey: true });
    const input = document.createElement("input");
    document.body.append(input);
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "h", bubbles: true }));
    expect(handler).not.toHaveBeenCalled();
    dispose();
    typeKey("h", "KeyH");
    expect(handler).not.toHaveBeenCalled();
  });
});
