// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import { createSelectionBox } from "../../src/ui/selectionBox";

let host: HTMLElement;
let anchor: HTMLElement;

beforeEach(() => {
  host = document.createElement("div");
  anchor = document.createElement("div");
  host.getBoundingClientRect = () => ({ left: 0, top: 0 }) as DOMRect;
  anchor.getBoundingClientRect = () => ({ left: 0, top: 0 }) as DOMRect;
});

const box = (): HTMLElement | null => host.querySelector<HTMLElement>(".ui-selection-box");

describe("selection box", () => {
  it("is hidden until shown", () => {
    createSelectionBox(host, anchor);
    expect(box()?.hidden).toBe(true);
  });

  it("positions itself from the rectangle", () => {
    const selectionBox = createSelectionBox(host, anchor);
    selectionBox.show({ x0: 12, y0: 30, x1: 112, y1: 80 });
    expect(box()?.hidden).toBe(false);
    expect(box()?.style.left).toBe("12px");
    expect(box()?.style.top).toBe("30px");
    expect(box()?.style.width).toBe("100px");
    expect(box()?.style.height).toBe("50px");
  });

  it("hides again", () => {
    const selectionBox = createSelectionBox(host, anchor);
    selectionBox.show({ x0: 1, y0: 2, x1: 30, y1: 40 });
    selectionBox.hide();
    expect(box()?.hidden).toBe(true);
  });

  it("removes its element on dispose", () => {
    createSelectionBox(host, anchor).dispose();
    expect(box()).toBeNull();
  });

  it("offsets the rectangle by where the canvas sits inside the host", () => {
    host.getBoundingClientRect = () => ({ left: 4, top: 5 }) as DOMRect;
    anchor.getBoundingClientRect = () => ({ left: 10, top: 20 }) as DOMRect;
    createSelectionBox(host, anchor).show({ x0: 12, y0: 30, x1: 112, y1: 80 });
    expect(box()?.style.left).toBe("18px");
    expect(box()?.style.top).toBe("45px");
    expect(box()?.style.width).toBe("100px");
  });
});
