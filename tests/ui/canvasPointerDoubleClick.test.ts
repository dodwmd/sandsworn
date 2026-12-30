// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bindCanvasPointer } from "../../src/ui/canvasPointer";
import { createCanvas } from "./support/pointerFixture";

const doubleClick = vi.fn();
let canvas: HTMLCanvasElement;
let dispose: () => void;

beforeEach(() => {
  vi.resetAllMocks();
  canvas = createCanvas();
  dispose = bindCanvasPointer(canvas, {
    preview: vi.fn(),
    select: vi.fn(),
    order: vi.fn(),
    doubleClick,
  });
});

afterEach(() => {
  dispose();
  document.body.replaceChildren();
});

function clickAt(x: number, y: number, detail: number, to: [number, number] = [x, y]): void {
  const at = (px: number, py: number, type: string): MouseEvent =>
    new MouseEvent(type, { bubbles: true, clientX: px + 10, clientY: py + 20, detail });
  canvas.dispatchEvent(at(x, y, "mousedown"));
  window.dispatchEvent(at(to[0], to[1], "mouseup"));
}

describe("double click", () => {
  it("reports the point of a second quick click", () => {
    clickAt(100, 80, 1);
    clickAt(100, 80, 2);
    expect(doubleClick).toHaveBeenCalledTimes(1);
    expect(doubleClick).toHaveBeenCalledWith({ sx: 100, sy: 80 }, { shift: false, ctrl: false });
  });

  it("does not report a third click of a triple click", () => {
    clickAt(100, 80, 3);
    expect(doubleClick).not.toHaveBeenCalled();
  });

  it("does not report a single click or a double press that turned into a drag", () => {
    clickAt(100, 80, 1);
    clickAt(100, 80, 2, [160, 140]);
    expect(doubleClick).not.toHaveBeenCalled();
  });
});
