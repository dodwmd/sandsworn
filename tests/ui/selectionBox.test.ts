// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import { createSelectionBox } from "../../src/ui/selectionBox";

let host: HTMLElement;

beforeEach(() => {
  host = document.createElement("div");
});

const box = (): HTMLElement | null => host.querySelector<HTMLElement>(".ui-selection-box");

describe("selection box", () => {
  it("is hidden until shown", () => {
    createSelectionBox(host);
    expect(box()?.hidden).toBe(true);
  });

  it("positions itself from the rectangle", () => {
    const selectionBox = createSelectionBox(host);
    selectionBox.show({ x0: 12, y0: 30, x1: 112, y1: 80 });
    expect(box()?.hidden).toBe(false);
    expect(box()?.style.left).toBe("12px");
    expect(box()?.style.top).toBe("30px");
    expect(box()?.style.width).toBe("100px");
    expect(box()?.style.height).toBe("50px");
  });

  it("hides again", () => {
    const selectionBox = createSelectionBox(host);
    selectionBox.show({ x0: 1, y0: 2, x1: 30, y1: 40 });
    selectionBox.hide();
    expect(box()?.hidden).toBe(true);
  });

  it("removes its element on dispose", () => {
    createSelectionBox(host).dispose();
    expect(box()).toBeNull();
  });
});
