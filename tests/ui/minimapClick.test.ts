// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { bindMinimapClick } from "../../src/ui/minimapClick";
import { mouse, sizedElement } from "./support/pointerFixture";

const MAP = { width: 96, height: 64 };
const MINIMAP = { width: 48, height: 32 };

let dispose: () => void = () => undefined;
const onCell = vi.fn();

afterEach(() => {
  dispose();
  vi.resetAllMocks();
  document.body.replaceChildren();
});

function bind(cssWidth: number, cssHeight: number): HTMLElement {
  const element = sizedElement("canvas", cssWidth, cssHeight);
  dispose = bindMinimapClick(element, { map: MAP, minimap: MINIMAP }, onCell);
  return element;
}

describe("minimap click", () => {
  it("maps a click to the map cell with north (y 0) at the top", () => {
    const element = bind(48, 32);
    mouse(element, "mousedown", [6, 4]);
    expect(onCell).toHaveBeenLastCalledWith({ x: 12, y: 8 });
    mouse(element, "mousedown", [6, 28]);
    expect(onCell).toHaveBeenLastCalledWith({ x: 12, y: 56 });
  });

  it("scales CSS pixels to minimap pixels", () => {
    const element = bind(96, 64);
    mouse(element, "mousedown", [12, 8]);
    expect(onCell).toHaveBeenCalledWith({ x: 12, y: 8 });
  });

  it("ignores the right button", () => {
    const element = bind(48, 32);
    mouse(element, "mousedown", [6, 4], { button: 2 });
    expect(onCell).not.toHaveBeenCalled();
  });

  it("ignores clicks when the element has no size", () => {
    const element = bind(0, 0);
    mouse(element, "mousedown", [6, 4]);
    expect(onCell).not.toHaveBeenCalled();
  });

  it("ignores clicks when only the width or only the height is zero", () => {
    mouse(bind(0, 32), "mousedown", [6, 4]);
    mouse(bind(48, 0), "mousedown", [6, 4]);
    expect(onCell).not.toHaveBeenCalled();
  });

  it("stops after dispose", () => {
    const element = bind(48, 32);
    dispose();
    mouse(element, "mousedown", [6, 4]);
    expect(onCell).not.toHaveBeenCalled();
  });
});
