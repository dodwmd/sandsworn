// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bindBattleInput, type BattleInput } from "../../src/ui/battleInput";
import { bindCanvasPointer } from "../../src/ui/canvasPointer";
import { routePlacement, type PlacementPorts } from "../../src/ui/placementInput";
import { createCanvas, mouse, press } from "./support/pointerFixture";

const PLAYER = 0;
const SHIFT = { shift: true, ctrl: false };

describe("pointer hover", () => {
  let canvas: HTMLCanvasElement;
  let dispose: () => void;
  const hover = vi.fn();
  const release = vi.fn();
  const select = vi.fn();

  beforeEach(() => {
    vi.resetAllMocks();
    canvas = createCanvas();
    dispose = bindCanvasPointer(canvas, {
      preview: vi.fn(),
      select,
      order: vi.fn(),
      hover,
      release,
    });
  });

  afterEach(() => {
    dispose();
    document.body.replaceChildren();
  });

  it("reports the pointer position in canvas pixels while it moves over the canvas", () => {
    mouse(canvas, "mousemove", [40, 55]);
    expect(hover).toHaveBeenCalledExactlyOnceWith({ sx: 40, sy: 55 });
  });

  it("reports the release point after the selection on a left button release", () => {
    mouse(canvas, "mousedown", [10, 20]);
    mouse(window, "mouseup", [60, 70]);
    expect(release).toHaveBeenCalledExactlyOnceWith({ sx: 60, sy: 70 }, true);
    expect(select.mock.invocationCallOrder[0]).toBeLessThan(release.mock.invocationCallOrder[0]);
  });

  it("stops reporting after dispose", () => {
    dispose();
    mouse(canvas, "mousemove", [40, 55]);
    expect(hover).not.toHaveBeenCalled();
  });
});

describe("routePlacement", () => {
  const base = {
    preview: vi.fn(),
    select: vi.fn(),
    order: vi.fn(),
    hover: vi.fn(),
    release: vi.fn(),
    drag: vi.fn(),
  };
  let busy = false;
  const placement: PlacementPorts = {
    active: () => busy,
    press: vi.fn(),
    abort: vi.fn(),
    drag: vi.fn(),
    hover: vi.fn(),
    confirm: vi.fn(),
    cancel: vi.fn(),
    onStart: () => vi.fn(),
  };
  const rect = { x0: 1, y0: 2, x1: 3, y1: 4 };
  const mods = { shift: false, ctrl: false };

  beforeEach(() => {
    vi.resetAllMocks();
    busy = false;
  });

  it("passes everything through while idle", () => {
    const routed = routePlacement(base, placement);
    routed.preview(rect);
    routed.select(rect, mods);
    routed.order({ sx: 5, sy: 6 }, SHIFT);
    routed.hover?.({ sx: 7, sy: 8 });
    routed.release?.({ sx: 9, sy: 9 }, true);
    expect(base.release).toHaveBeenCalledWith({ sx: 9, sy: 9 }, true);
    expect(base.preview).toHaveBeenCalledWith(rect);
    expect(base.select).toHaveBeenCalledWith(rect, mods);
    expect(base.order).toHaveBeenCalledWith({ sx: 5, sy: 6 }, SHIFT);
    expect(placement.confirm).not.toHaveBeenCalled();
    expect(placement.cancel).not.toHaveBeenCalled();
    expect(placement.hover).not.toHaveBeenCalled();
  });

  it("confirms on left click and cancels on right click while placing", () => {
    busy = true;
    const routed = routePlacement(base, placement);
    routed.select(rect, mods);
    routed.release?.({ sx: 3, sy: 4 }, true);
    routed.order({ sx: 5, sy: 6 }, SHIFT);
    expect(placement.confirm).toHaveBeenCalledExactlyOnceWith({ sx: 3, sy: 4 }, true);
    expect(placement.cancel).toHaveBeenCalledOnce();
    expect(base.select).not.toHaveBeenCalled();
    expect(base.order).not.toHaveBeenCalled();
  });

  it("moves the ghost instead of drawing a selection box while placing", () => {
    busy = true;
    const routed = routePlacement(base, placement);
    routed.preview(rect);
    routed.hover?.({ sx: 7, sy: 8 });
    expect(base.preview).not.toHaveBeenCalled();
    expect(placement.hover).toHaveBeenCalledExactlyOnceWith({ sx: 7, sy: 8 });
  });

  it("keeps a drag that began in placement mode from becoming a box select", () => {
    busy = true;
    const routed = routePlacement(base, placement);
    routed.press?.({ sx: 1, sy: 1 });
    busy = false;
    routed.drag?.({ sx: 9, sy: 9 }, true);
    routed.preview(rect);
    routed.select(rect, mods);
    routed.release?.({ sx: 9, sy: 9 }, true);
    expect(placement.press).toHaveBeenCalledExactlyOnceWith({ sx: 1, sy: 1 });
    expect(placement.drag).toHaveBeenCalledOnce();
    expect(placement.confirm).toHaveBeenCalledExactlyOnceWith({ sx: 9, sy: 9 }, true);
    expect(base.preview).not.toHaveBeenCalled();
    expect(base.select).not.toHaveBeenCalled();
  });

  it("lets a drag that began outside placement mode select, and forgets the gesture on release", () => {
    const routed = routePlacement(base, placement);
    routed.press?.({ sx: 1, sy: 1 });
    routed.select(rect, mods);
    expect(base.select).toHaveBeenCalledOnce();
    expect(placement.press).not.toHaveBeenCalled();
    busy = true;
    routed.press?.({ sx: 2, sy: 2 });
    routed.release?.({ sx: 2, sy: 2 }, true);
    busy = false;
    routed.select(rect, mods);
    expect(base.select).toHaveBeenCalledTimes(2);
  });

  it("aborts the placement gesture on blur and then selects normally", () => {
    busy = true;
    const routed = routePlacement(base, placement);
    routed.press?.({ sx: 1, sy: 1 });
    routed.abort?.();
    expect(placement.abort).toHaveBeenCalledOnce();
    busy = false;
    routed.select(rect, mods);
    expect(base.select).toHaveBeenCalledOnce();
  });

  it("hands the on-canvas flag of a drag and a release on to placement and to the handlers", () => {
    busy = true;
    const routed = routePlacement(base, placement);
    routed.press?.({ sx: 1, sy: 1 });
    routed.drag?.({ sx: 2, sy: 2 }, false);
    routed.release?.({ sx: 3, sy: 3 }, false);
    expect(placement.drag).toHaveBeenCalledExactlyOnceWith({ sx: 2, sy: 2 }, false);
    expect(placement.confirm).toHaveBeenCalledExactlyOnceWith({ sx: 3, sy: 3 }, false);
    expect(base.drag).toHaveBeenCalledExactlyOnceWith({ sx: 2, sy: 2 }, false);
    expect(base.release).toHaveBeenCalledExactlyOnceWith({ sx: 3, sy: 3 }, false);
  });

  it("paints along a drag while placing and ignores it otherwise", () => {
    const routed = routePlacement(base, placement);
    routed.drag?.({ sx: 1, sy: 1 }, true);
    expect(placement.drag).not.toHaveBeenCalled();
    busy = true;
    routed.drag?.({ sx: 2, sy: 2 }, true);
    expect(placement.drag).toHaveBeenCalledExactlyOnceWith({ sx: 2, sy: 2 }, true);
  });
});

describe("battle input with placement", () => {
  let canvas: HTMLCanvasElement;
  let input: BattleInput;
  let busy: boolean;
  let overlayOpen = false;
  const submit = vi.fn();
  const placement: PlacementPorts = {
    active: () => busy,
    press: vi.fn(),
    abort: vi.fn(),
    drag: vi.fn(),
    hover: vi.fn(),
    confirm: vi.fn(),
    cancel: vi.fn(),
    onStart: () => vi.fn(),
  };

  beforeEach(() => {
    vi.resetAllMocks();
    busy = true;
    canvas = createCanvas();
    const host = document.createElement("div");
    document.body.append(host);
    input = bindBattleInput({
      player: PLAYER,
      canvas,
      cursor: { set: () => undefined },
      host,
      unitPoints: () => [{ id: 3, sx: 130, sy: 80, owner: PLAYER }],
      lookup: () => undefined,
      targetAt: () => ({ kind: "ground", x: 1, y: 1 }),
      submit,
      placement,
      overlayOpen: () => overlayOpen,
    });
  });

  afterEach(() => {
    input.dispose();
    document.body.replaceChildren();
  });

  it("a left click on the canvas confirms the placement and keeps the selection", () => {
    mouse(canvas, "mousedown", [130, 80]);
    mouse(window, "mouseup", [130, 80]);
    expect(placement.confirm).toHaveBeenCalledExactlyOnceWith({ sx: 130, sy: 80 }, true);
    expect(input.selection()).toEqual([]);
  });

  it("a right click cancels the placement and issues no order", () => {
    mouse(canvas, "contextmenu", [50, 50], { button: 2 });
    expect(placement.cancel).toHaveBeenCalledOnce();
    expect(submit).not.toHaveBeenCalled();
  });

  it("Escape cancels the placement", () => {
    press("Escape");
    expect(placement.cancel).toHaveBeenCalledOnce();
  });

  it("moving over the canvas hovers the ghost", () => {
    mouse(canvas, "mousemove", [20, 30]);
    expect(placement.hover).toHaveBeenCalledExactlyOnceWith({ sx: 20, sy: 30 });
  });

  it("leaves Escape to the open help overlay and cancels on the next press", () => {
    overlayOpen = true;
    press("Escape");
    expect(placement.cancel).not.toHaveBeenCalled();
    overlayOpen = false;
    press("Escape");
    expect(placement.cancel).toHaveBeenCalledOnce();
  });

  it("leaves Escape alone when no placement is active", () => {
    busy = false;
    press("Escape");
    expect(placement.cancel).not.toHaveBeenCalled();
  });
});
