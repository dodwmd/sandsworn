// @vitest-environment happy-dom
import type { HudRects } from "../../src/game/hudRects";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mountHoverTip, type HoverTip, type HoverTipDeps } from "../../src/game/hoverTip";
import type { TipSources } from "../../src/game/tipContent";
import type { HoverTarget } from "../../src/game/tipContent";
import { mouse, sizedElement } from "../ui/support/pointerFixture";

const noHud: HudRects = { boxes: () => [], contains: () => false, dispose: () => undefined };
const AT: [number, number] = [100, 80];

interface Setup {
  canvas: HTMLCanvasElement;
  host: HTMLElement;
  tip: HoverTip;
  node: () => HTMLElement;
  state: { tick: number; lines: readonly string[] | undefined };
  targetAt: ReturnType<typeof vi.fn<() => HoverTarget | null>>;
}

function setup(overrides: Partial<HoverTipDeps> = {}): Setup {
  const canvas = sizedElement("canvas", 800, 600);
  const host = document.createElement("div");
  document.body.append(host);
  const state = { tick: 1, lines: ["Glint: 40"] as readonly string[] | undefined };
  const targetAt = vi.fn((): HoverTarget | null => ({ kind: "cell", x: 1, y: 1 }));
  const deps: HoverTipDeps = {
    host,
    canvas,
    sources: () => ({ snapshot: { tick: state.tick } }) as TipSources,
    describe: () => state.lines,
    targetAt,
    suppressed: () => false,
    hud: noHud,
    ...overrides,
  };
  const tip = mountHoverTip(deps);
  const node = (): HTMLElement => {
    const found = host.querySelector<HTMLElement>('[role="tooltip"]');
    if (!found) throw new Error("no tooltip");
    return found;
  };
  return { canvas, host, tip, node, state, targetAt };
}

afterEach(() => {
  document.body.replaceChildren();
});

describe("mountHoverTip", () => {
  it("shows nothing until the pointer moves over the canvas", () => {
    const { tip, node } = setup();
    tip.step();
    expect(node().hidden).toBe(true);
  });

  it("shows the lines of the hovered target and follows the pointer", () => {
    const { canvas, tip, node } = setup();
    mouse(canvas, "mousemove", AT);
    tip.step();
    expect(node().hidden).toBe(false);
    expect(node().textContent).toBe("Glint: 40");
    const left = node().style.left;
    mouse(canvas, "mousemove", [200, 80]);
    tip.step();
    expect(node().style.left).not.toBe(left);
  });

  it("hides when the pointer leaves the canvas", () => {
    const { canvas, tip, node } = setup();
    mouse(canvas, "mousemove", AT);
    tip.step();
    canvas.dispatchEvent(new MouseEvent("mouseleave"));
    tip.step();
    expect(node().hidden).toBe(true);
  });

  it("places the tip beside a HUD box instead of over it", () => {
    const panel = { left: 120, top: 0, right: 400, bottom: 400 };
    const hud = { ...noHud, boxes: () => [panel] };
    const { canvas, tip, node } = setup({ hud });
    Object.defineProperty(node(), "offsetWidth", { value: 100 });
    Object.defineProperty(node(), "offsetHeight", { value: 40 });
    mouse(canvas, "mousemove", AT);
    tip.step();
    expect(Number.parseFloat(node().style.left) + 100).toBeLessThanOrEqual(panel.left);
  });

  it("hides in a gutter where every placement would cover a HUD box", () => {
    const gutter = [
      { left: 0, top: 0, right: 100, bottom: 600 },
      { left: 112, top: 0, right: 800, bottom: 600 },
    ];
    const hud = { ...noHud, boxes: () => gutter };
    const { canvas, tip, node } = setup({ hud });
    Object.defineProperty(node(), "offsetWidth", { value: 100 });
    Object.defineProperty(node(), "offsetHeight", { value: 40 });
    mouse(canvas, "mousemove", [104, 80]);
    tip.step();
    expect(node().hidden).toBe(true);
  });

  it("shows again when the pointer leaves the gutter for open ground", () => {
    let boxes = [
      { left: 0, top: 0, right: 100, bottom: 600 },
      { left: 112, top: 0, right: 800, bottom: 600 },
    ];
    const hud = { ...noHud, boxes: () => boxes };
    const { canvas, tip, node } = setup({ hud });
    Object.defineProperty(node(), "offsetWidth", { value: 100 });
    Object.defineProperty(node(), "offsetHeight", { value: 40 });
    mouse(canvas, "mousemove", [104, 80]);
    tip.step();
    boxes = [];
    mouse(canvas, "mousemove", [106, 80]);
    tip.step();
    expect(node().hidden).toBe(false);
  });

  it("hides over the HUD", () => {
    let covered = false;
    const hud = { ...noHud, contains: () => covered };
    const { canvas, tip, node } = setup({ hud });
    mouse(canvas, "mousemove", AT);
    tip.step();
    covered = true;
    mouse(canvas, "mousemove", [101, 80]);
    tip.step();
    expect(node().hidden).toBe(true);
  });

  it("hides while a button is down and comes back after the release", () => {
    const { canvas, tip, node } = setup();
    mouse(canvas, "mousemove", AT);
    tip.step();
    mouse(canvas, "mousedown", AT);
    mouse(canvas, "mousemove", [150, 120]);
    tip.step();
    expect(node().hidden).toBe(true);
    mouse(window, "mouseup", [150, 120]);
    mouse(canvas, "mousemove", [152, 120]);
    tip.step();
    expect(node().hidden).toBe(false);
  });

  it("hides when the pointer arrives with a button already held", () => {
    const { canvas, tip, node } = setup();
    canvas.dispatchEvent(new MouseEvent("mousemove", { clientX: 110, clientY: 100, buttons: 1 }));
    tip.step();
    expect(node().hidden).toBe(true);
  });

  it("hides while a placement or an overlay suppresses it", () => {
    let suppressed = false;
    const { canvas, tip, node } = setup({ suppressed: () => suppressed });
    mouse(canvas, "mousemove", AT);
    tip.step();
    suppressed = true;
    tip.step();
    expect(node().hidden).toBe(true);
    suppressed = false;
    mouse(canvas, "mousemove", [101, 80]);
    tip.step();
    expect(node().hidden).toBe(false);
  });

  it("hides over a spot with nothing to say", () => {
    const { canvas, tip, node, state } = setup();
    state.lines = undefined;
    mouse(canvas, "mousemove", AT);
    tip.step();
    expect(node().hidden).toBe(true);
  });

  it("hides over a spot outside the map", () => {
    const { canvas, tip, node, targetAt } = setup();
    targetAt.mockReturnValue(null);
    mouse(canvas, "mousemove", AT);
    tip.step();
    expect(node().hidden).toBe(true);
  });

  it("refreshes the content when a new snapshot arrives with the pointer still", () => {
    const { canvas, tip, node, state } = setup();
    mouse(canvas, "mousemove", AT);
    tip.step();
    state.tick = 2;
    state.lines = ["Glint: 25"];
    tip.step();
    expect(node().textContent).toBe("Glint: 25");
  });

  it("looks the target up again only when the pointer moved or the tick changed", () => {
    const { canvas, tip, targetAt } = setup();
    mouse(canvas, "mousemove", AT);
    tip.step();
    tip.step();
    tip.step();
    expect(targetAt).toHaveBeenCalledTimes(1);
    mouse(canvas, "mousemove", [110, 80]);
    tip.step();
    expect(targetAt).toHaveBeenCalledTimes(2);
  });

  it("stays hidden before the first snapshot", () => {
    const { canvas, tip, node } = setup({ sources: () => undefined });
    mouse(canvas, "mousemove", AT);
    tip.step();
    expect(node().hidden).toBe(true);
  });

  it("removes its tooltip and listeners on dispose", () => {
    const { canvas, tip, host, targetAt } = setup();
    tip.dispose();
    expect(host.querySelector('[role="tooltip"]')).toBeNull();
    mouse(canvas, "mousemove", AT);
    tip.step();
    expect(targetAt).not.toHaveBeenCalled();
  });
});
