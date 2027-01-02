// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bindCanvasPointer } from "../../src/ui/canvasPointer";
import { coverWithHud, createCanvas, mouse } from "./support/pointerFixture";

let canvas: HTMLCanvasElement;
let dispose: () => void;
const preview = vi.fn();
const select = vi.fn();
const order = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  canvas = createCanvas();
  dispose = bindCanvasPointer(canvas, { preview, select, order });
});

afterEach(() => {
  dispose();
  document.body.replaceChildren();
});

describe("canvas pointer gesture reports", () => {
  it("reports the press point, each drag point and the abort on blur", () => {
    const press = vi.fn();
    const drag = vi.fn();
    const abort = vi.fn();
    dispose();
    dispose = bindCanvasPointer(canvas, { preview, select, order, press, drag, abort });
    mouse(canvas, "mousemove", [5, 5]);
    expect(drag).not.toHaveBeenCalled();
    mouse(canvas, "mousedown", [10, 20]);
    expect(press).toHaveBeenCalledExactlyOnceWith({ sx: 10, sy: 20 });
    mouse(window, "mousemove", [30, 40]);
    expect(drag).toHaveBeenCalledExactlyOnceWith({ sx: 30, sy: 40 }, true);
    window.dispatchEvent(new Event("blur"));
    expect(abort).toHaveBeenCalledOnce();
    mouse(window, "mousemove", [50, 60]);
    expect(drag).toHaveBeenCalledOnce();
  });
});

describe("canvas pointer visibility", () => {
  it("tells the drag and the release whether the point is over the canvas itself", () => {
    const drag = vi.fn();
    const release = vi.fn();
    dispose();
    dispose = bindCanvasPointer(canvas, { preview, select, order, drag, release });
    mouse(canvas, "mousedown", [10, 20]);
    mouse(canvas, "mousemove", [30, 40]);
    mouse(canvas, "mousemove", [900, 40]);
    mouse(canvas, "mousemove", [30, -30]);
    expect(drag.mock.calls.map((call: unknown[]) => call[1])).toEqual([true, false, false]);
    mouse(canvas, "mouseup", [900, 40]);
    expect(release).toHaveBeenCalledExactlyOnceWith({ sx: 900, sy: 40 }, false);
  });

  it("treats a point under another element as off the canvas", () => {
    const drag = vi.fn();
    dispose();
    dispose = bindCanvasPointer(canvas, { preview, select, order, drag });
    coverWithHud(20, 40, 100, 100);
    mouse(canvas, "mousedown", [10, 20]);
    mouse(canvas, "mousemove", [30, 40]);
    expect(drag).toHaveBeenCalledExactlyOnceWith({ sx: 30, sy: 40 }, false);
  });
});

describe("canvas pointer hover under the HUD", () => {
  it("does not report a hover for a point another element covers, even if the canvas gets the event", () => {
    const hover = vi.fn();
    dispose();
    dispose = bindCanvasPointer(canvas, { preview, select, order, hover });
    mouse(canvas, "mousemove", [30, 40]);
    expect(hover).toHaveBeenCalledExactlyOnceWith({ sx: 30, sy: 40 });
    coverWithHud(20, 40, 100, 100);
    mouse(canvas, "mousemove", [50, 60]);
    expect(hover).toHaveBeenCalledOnce();
  });
});

describe("canvas pointer", () => {
  it("reports the drag rectangle in canvas pixels, normalised, on release", () => {
    mouse(canvas, "mousedown", [200, 150]);
    mouse(window, "mouseup", [120, 90]);
    expect(select).toHaveBeenCalledWith(
      { x0: 120, y0: 90, x1: 200, y1: 150 },
      { shift: false, ctrl: false },
    );
  });

  it("treats a press and release in place as a degenerate rectangle", () => {
    mouse(canvas, "mousedown", [33, 44]);
    mouse(window, "mouseup", [33, 44]);
    expect(select).toHaveBeenCalledWith(
      { x0: 33, y0: 44, x1: 33, y1: 44 },
      { shift: false, ctrl: false },
    );
  });

  it("passes the shift and ctrl state at release", () => {
    mouse(canvas, "mousedown", [5, 6]);
    mouse(window, "mouseup", [5, 6], { shiftKey: true, ctrlKey: true });
    expect(select.mock.calls[0]?.[1]).toEqual({ shift: true, ctrl: true });
  });

  it("previews the box only once the drag exceeds the click size", () => {
    mouse(canvas, "mousedown", [100, 100]);
    mouse(window, "mousemove", [102, 103]);
    expect(preview).toHaveBeenLastCalledWith(null);
    mouse(window, "mousemove", [140, 103]);
    expect(preview).toHaveBeenLastCalledWith({ x0: 100, y0: 100, x1: 140, y1: 103 });
  });

  it("hides the preview when the button is released", () => {
    mouse(canvas, "mousedown", [100, 100]);
    mouse(window, "mouseup", [160, 180]);
    expect(preview).toHaveBeenLastCalledWith(null);
  });

  it("ignores moves and releases that did not start on the canvas", () => {
    mouse(window, "mousemove", [50, 60]);
    mouse(window, "mouseup", [50, 60]);
    expect(select).not.toHaveBeenCalled();
    expect(preview).not.toHaveBeenCalled();
  });

  it("ignores the right and middle buttons for selection", () => {
    mouse(canvas, "mousedown", [5, 6], { button: 2 });
    mouse(canvas, "mousedown", [5, 6], { button: 1 });
    mouse(window, "mouseup", [50, 60]);
    expect(select).not.toHaveBeenCalled();
  });

  it("ignores the release of another button during a drag", () => {
    mouse(canvas, "mousedown", [5, 6]);
    mouse(window, "mouseup", [50, 60], { button: 2 });
    expect(select).not.toHaveBeenCalled();
    mouse(window, "mouseup", [50, 60]);
    expect(select).toHaveBeenCalledTimes(1);
  });

  it("does not select twice for one press", () => {
    mouse(canvas, "mousedown", [5, 6]);
    mouse(window, "mouseup", [50, 60]);
    mouse(window, "mouseup", [50, 60]);
    expect(select).toHaveBeenCalledTimes(1);
  });

  it("issues an order at the right-click position and suppresses the menu", () => {
    const event = mouse(canvas, "contextmenu", [321, 87], { button: 2 });
    expect(order).toHaveBeenCalledWith({ sx: 321, sy: 87 }, { shift: false, ctrl: false });
    expect(event.defaultPrevented).toBe(true);
  });

  it("passes the shift and ctrl keys held during the right click", () => {
    mouse(canvas, "contextmenu", [1, 2], { button: 2, shiftKey: true });
    expect(order).toHaveBeenLastCalledWith({ sx: 1, sy: 2 }, { shift: true, ctrl: false });
    mouse(canvas, "contextmenu", [1, 2], { button: 2, ctrlKey: true });
    expect(order).toHaveBeenLastCalledWith({ sx: 1, sy: 2 }, { shift: false, ctrl: true });
  });

  it("cancels the drag when the window loses focus", () => {
    mouse(canvas, "mousedown", [5, 6]);
    window.dispatchEvent(new Event("blur"));
    mouse(window, "mouseup", [50, 60]);
    expect(select).not.toHaveBeenCalled();
    expect(preview).toHaveBeenLastCalledWith(null);
  });

  it("only the canvas starts a drag or an order, not a sibling element", () => {
    const sibling = document.createElement("div");
    document.body.append(sibling);
    mouse(sibling, "mousedown", [5, 6]);
    mouse(window, "mouseup", [50, 60]);
    const menu = mouse(sibling, "contextmenu", [5, 6], { button: 2 });
    expect(select).not.toHaveBeenCalled();
    expect(order).not.toHaveBeenCalled();
    expect(menu.defaultPrevented).toBe(false);
  });

  it("stops listening after dispose", () => {
    dispose();
    mouse(canvas, "mousedown", [5, 6]);
    mouse(window, "mouseup", [50, 60]);
    mouse(canvas, "contextmenu", [5, 6]);
    expect(select).not.toHaveBeenCalled();
    expect(order).not.toHaveBeenCalled();
  });
});
