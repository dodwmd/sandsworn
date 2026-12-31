// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { mountMouseTip, type MouseTip } from "../../src/ui/mouseTip";

const AREA = { left: 0, top: 0, right: 800, bottom: 600 };

function mounted(): { host: HTMLElement; tip: MouseTip; node: HTMLElement } {
  const host = document.createElement("div");
  document.body.append(host);
  const tip = mountMouseTip(host);
  const node = host.querySelector<HTMLElement>('[role="tooltip"]');
  if (!node) throw new Error("no tooltip node");
  return { host, tip, node };
}

function measured(node: HTMLElement, width: number, height: number): void {
  node.getBoundingClientRect = () => ({ width, height }) as DOMRect;
}

afterEach(() => {
  document.body.replaceChildren();
});

describe("mountMouseTip", () => {
  it("adds a hidden tooltip that never takes the pointer", () => {
    const { node } = mounted();
    expect(node.hidden).toBe(true);
    expect(node.getAttribute("role")).toBe("tooltip");
  });

  it("shows its lines, one row each, at the placed position", () => {
    const { tip, node } = mounted();
    tip.show(["Glint: 12", "Last seen"]);
    tip.moveTo({ x: 100, y: 80 }, AREA, []);
    expect(node.hidden).toBe(false);
    expect(Array.from(node.children, (row) => row.textContent)).toEqual(["Glint: 12", "Last seen"]);
    expect(node.style.left).toBe("116px");
    expect(node.style.top).toBe("96px");
  });

  it("places the tip by its real width and height, not by one for the other", () => {
    const { tip, node } = mounted();
    measured(node, 200, 40);
    tip.show(["Glint: 12"]);
    tip.moveTo({ x: 790, y: 590 }, AREA, []);
    expect(node.style.left).toBe(`${String(790 - 16 - 200)}px`);
    expect(node.style.top).toBe(`${String(590 - 16 - 40)}px`);
  });

  it("places by the size rounded up, so a fractional tip cannot end past the edge", () => {
    const { tip, node } = mounted();
    measured(node, 50.09, 26.25);
    tip.show(["Sand"]);
    tip.moveTo({ x: 700, y: 599 }, AREA, [{ left: 0, top: 0, right: 800, bottom: 500 }]);
    expect(node.style.top).toBe(`${String(599 - 16 - 27)}px`);
    tip.moveTo({ x: 790, y: 300 }, AREA, []);
    expect(node.style.left).toBe(`${String(790 - 16 - 51)}px`);
  });

  it("hides when every placement would cover a HUD box", () => {
    const { tip, node } = mounted();
    measured(node, 100, 30);
    tip.show(["Glint: 12"]);
    tip.moveTo({ x: 100, y: 80 }, AREA, [AREA]);
    expect(node.hidden).toBe(true);
    expect(tip.visible).toBe(false);
  });

  it("reuses its rows and writes the DOM only when the lines change", () => {
    const { tip, node } = mounted();
    tip.show(["Rock"]);
    const row = node.firstElementChild;
    tip.show(["Rock"]);
    tip.show(["Sand"]);
    expect(node.firstElementChild).toBe(row);
    expect(node.textContent).toBe("Sand");
    tip.show(["Sand", "Slab"]);
    tip.show(["Sand"]);
    expect(Array.from(node.children)).toHaveLength(1);
  });

  it("hides and reports whether it is showing", () => {
    const { tip, node } = mounted();
    expect(tip.visible).toBe(false);
    tip.show(["Sand"]);
    expect(tip.visible).toBe(true);
    tip.hide();
    expect(node.hidden).toBe(true);
    expect(tip.visible).toBe(false);
  });

  it("removes its node on dispose", () => {
    const { tip, host } = mounted();
    tip.dispose();
    expect(host.querySelector('[role="tooltip"]')).toBeNull();
  });
});
