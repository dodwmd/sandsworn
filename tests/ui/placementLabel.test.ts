// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import { createPlacementLabel } from "../../src/ui/placementLabel";

const CANVAS = { w: 800, h: 600 };
const LABEL = { w: 100, h: 24 };
const HOST_AT = { left: 5, top: 7 };
const CANVAS_AT = { left: 15, top: 27 };

let hudFrom = Infinity;
let hudTop = Infinity;
let toggleBoxes: { left: number; top: number; size?: number }[] = [];
const TOGGLE_SIZE = 1;

function define(target: object, name: string, value: number): void {
  Object.defineProperty(target, name, { value, configurable: true });
}

function mountHud(className: string, from: () => { left: number; top: number }): void {
  const hud = document.createElement("div");
  hud.className = className;
  hud.getBoundingClientRect = () => {
    const { left, top } = from();
    const empty = !Number.isFinite(left + top);
    return (
      empty ? { left: 0, top: 0, right: 0, bottom: 0 } : { left, top, right: 5000, bottom: 5000 }
    ) as DOMRect;
  };
  document.body.append(hud);
}

function mountToggle(index: number): void {
  const toggle = document.createElement("div");
  toggle.className = "ui-help-toggle";
  toggle.getBoundingClientRect = () => {
    const box = toggleBoxes.at(index);
    if (!box) return { left: 0, top: 0, right: 0, bottom: 0 } as DOMRect;
    const left = CANVAS_AT.left + box.left;
    const top = CANVAS_AT.top + box.top;
    return {
      left,
      top,
      right: left + (box.size ?? TOGGLE_SIZE),
      bottom: top + (box.size ?? TOGGLE_SIZE),
    } as DOMRect;
  };
  document.body.append(toggle);
}

function mounted(canvasHeight = CANVAS.h): {
  label: ReturnType<typeof createPlacementLabel>;
  node: HTMLElement;
} {
  const host = document.createElement("div");
  const canvas = document.createElement("canvas");
  host.append(canvas);
  document.body.append(host);
  host.getBoundingClientRect = () => ({ ...HOST_AT }) as DOMRect;
  canvas.getBoundingClientRect = () =>
    ({
      ...CANVAS_AT,
      right: CANVAS_AT.left + CANVAS.w,
      bottom: CANVAS_AT.top + canvasHeight,
    }) as DOMRect;
  define(canvas, "clientWidth", CANVAS.w);
  define(canvas, "clientHeight", canvasHeight);
  mountHud("ui-side", () => ({ left: CANVAS_AT.left + hudFrom, top: -1000 }));
  mountHud("ui-minimap", () => ({ left: -1000, top: CANVAS_AT.top + hudTop }));
  for (let index = 0; index < 4; index++) mountToggle(index);
  const label = createPlacementLabel(host, canvas);
  const node = host.querySelector<HTMLElement>(".ui-placement-label");
  if (!node) throw new Error("label not mounted");
  define(node, "offsetWidth", LABEL.w);
  define(node, "offsetHeight", LABEL.h);
  return { label, node };
}

const placeAt = (node: HTMLElement): [string, string] => [node.style.left, node.style.top];
const offsetBy = (left: number, top: number): [string, string] => [
  `${String(HOST_ADJUST.left + left)}px`,
  `${String(HOST_ADJUST.top + top)}px`,
];
const HOST_ADJUST = {
  left: CANVAS_AT.left - HOST_AT.left,
  top: CANVAS_AT.top - HOST_AT.top,
};

beforeEach(() => {
  hudFrom = Infinity;
  hudTop = Infinity;
  toggleBoxes = [];
  document.body.replaceChildren();
});

describe("placement label", () => {
  it("starts hidden and shows its text above and to the right of the cursor", () => {
    const { label, node } = mounted();
    expect(node.hidden).toBe(true);
    label.show("Needs concrete", { sx: 100, sy: 200 });
    expect(node.hidden).toBe(false);
    expect(node.textContent).toBe("Needs concrete");
    expect(placeAt(node)).toEqual(offsetBy(100, 200 - 10 - LABEL.h));
  });

  it("moves with the canvas offset inside the host", () => {
    const { label, node } = mounted();
    label.show("x", { sx: 0, sy: 300 });
    expect(node.style.left).toBe("10px");
    expect(node.style.top).toBe("20px".replace("20", String(HOST_ADJUST.top + 300 - 10 - LABEL.h)));
  });

  it("flips to the left of the cursor near the right edge, and fits exactly at the edge", () => {
    const { label, node } = mounted();
    label.show("x", { sx: CANVAS.w - LABEL.w, sy: 300 });
    expect(placeAt(node)).toEqual(offsetBy(CANVAS.w - LABEL.w, 300 - 10 - LABEL.h));
    label.show("x", { sx: CANVAS.w - LABEL.w + 1, sy: 300 });
    expect(placeAt(node)).toEqual(offsetBy(CANVAS.w - LABEL.w + 1 - LABEL.w, 300 - 10 - LABEL.h));
  });

  it("drops below the cursor when there is no room above, and fits exactly at the top", () => {
    const { label, node } = mounted();
    label.show("x", { sx: 100, sy: 10 + LABEL.h });
    expect(placeAt(node)).toEqual(offsetBy(100, 0));
    label.show("x", { sx: 100, sy: 10 + LABEL.h - 1 });
    expect(placeAt(node)).toEqual(offsetBy(100, 10 + LABEL.h - 1 + 20));
  });

  it("goes below and to the left in the top right corner", () => {
    const { label, node } = mounted();
    label.show("x", { sx: CANVAS.w - 4, sy: 4 });
    expect(placeAt(node)).toEqual(offsetBy(CANVAS.w - 4 - LABEL.w, 24));
  });

  it("stays above the bottom edge by flipping above the cursor", () => {
    const { label, node } = mounted();
    label.show("x", { sx: 100, sy: CANVAS.h - 5 });
    expect(placeAt(node)).toEqual(offsetBy(100, CANVAS.h - 5 - 10 - LABEL.h));
  });

  it("keeps out from under a HUD element drawn over the canvas", () => {
    const { label, node } = mounted();
    hudFrom = 600;
    label.show("x", { sx: 550, sy: 300 });
    expect(placeAt(node)).toEqual(offsetBy(550 - LABEL.w, 300 - 10 - LABEL.h));
  });

  it("checks every corner of the label against the HUD", () => {
    const { label, node } = mounted();
    hudFrom = 100 + LABEL.w - 1;
    label.show("x", { sx: 100, sy: 300 });
    expect(placeAt(node)).toEqual(offsetBy(0, 300 - 10 - LABEL.h));
    hudFrom = 100 + LABEL.w;
    label.show("x", { sx: 100, sy: 300 });
    expect(placeAt(node)).toEqual(offsetBy(100, 300 - 10 - LABEL.h));
  });

  it("pulls the left spot inside the canvas when it covers less than the right one", () => {
    const { label, node } = mounted();
    hudFrom = 100;
    label.show("x", { sx: 50, sy: 300 });
    expect(placeAt(node)).toEqual(offsetBy(0, 300 - 10 - LABEL.h));
  });

  it("fits below the cursor exactly to the bottom edge of the canvas", () => {
    const { label, node } = mounted(60);
    label.show("x", { sx: 100, sy: 16 });
    expect(placeAt(node)).toEqual(offsetBy(100, 36));
    label.hide();
    label.show("x", { sx: 100, sy: 17 });
    expect(placeAt(node)).toEqual(offsetBy(100, 36));
  });

  it("prefers the spot with fewer covered points when two spots are both partly covered", () => {
    const { label, node } = mounted();
    hudFrom = 150;
    label.show("x", { sx: 100, sy: 300 });
    expect(placeAt(node)).toEqual(offsetBy(0, 300 - 10 - LABEL.h));
    hudFrom = 120;
    label.hide();
    label.show("x", { sx: 100, sy: 300 });
    expect(placeAt(node)).toEqual(offsetBy(0, 300 - 10 - LABEL.h));
  });

  it("sees a HUD button that sits between the corners of the label", () => {
    const { label, node } = mounted();
    const above = 300 - 10 - LABEL.h;
    toggleBoxes = [{ left: 100 + LABEL.w / 2, top: above + 4, size: 14 }];
    label.show("x", { sx: 100, sy: 300 });
    expect(placeAt(node)).toEqual(offsetBy(100 - LABEL.w, above));
  });

  it("looks at the bottom row of the label, not the row under it", () => {
    const { label, node } = mounted();
    hudTop = 290;
    label.show("x", { sx: 790, sy: 300 });
    expect(placeAt(node)).toEqual(offsetBy(690, 300 - 10 - LABEL.h));
  });

  it.each([
    ["top left", 0, 0],
    ["top right", LABEL.w - 1, 0],
    ["bottom left", 0, LABEL.h - 1],
    ["bottom right", LABEL.w - 1, LABEL.h - 1],
  ])("avoids a small HUD button under only the %s corner", (_name, dx, dy) => {
    const { label, node } = mounted();
    const above = 300 - 10 - LABEL.h;
    toggleBoxes = [{ left: 100 + dx, top: above + dy }];
    label.show("x", { sx: 100, sy: 300 });
    expect(placeAt(node)).toEqual(offsetBy(100 - LABEL.w, above));
  });

  it("takes the spot with the fewest covered points when none is clear", () => {
    const { label, node } = mounted();
    hudFrom = 100;
    label.show("x", { sx: 120, sy: 300 });
    expect(placeAt(node)).toEqual(offsetBy(120 - LABEL.w, 300 - 10 - LABEL.h));
  });

  it("keeps a corner-sized HUD button uncovered in a gap between two HUD blocks", () => {
    const { label, node } = mounted();
    hudFrom = 100;
    hudTop = 290;
    toggleBoxes = [{ left: 110, top: 280 }];
    label.show("x", { sx: 105, sy: 300 });
    expect(placeAt(node)).toEqual(offsetBy(105 - LABEL.w, 300 - 10 - LABEL.h));
  });

  it("keeps the last clear spot while the cursor sits where no spot is clear", () => {
    const { label, node } = mounted();
    hudFrom = 100;
    hudTop = 290;
    label.show("x", { sx: 0, sy: 250 });
    const clear = placeAt(node);
    label.show("x", { sx: 105, sy: 260 });
    expect(placeAt(node)).toEqual(clear);
  });

  it("keeps the last clear spot when every spot has exactly one corner under the HUD", () => {
    const { label, node } = mounted();
    label.show("x", { sx: 0, sy: 250 });
    const clear = placeAt(node);
    const above = 270 - 10 - LABEL.h;
    const below = 270 + 20;
    toggleBoxes = [
      { left: 130 + LABEL.w - 1, top: above + LABEL.h - 1 },
      { left: 130 - LABEL.w, top: above + LABEL.h - 1 },
      { left: 130, top: below },
      { left: 130 - 1, top: below },
    ];
    label.show("x", { sx: 130, sy: 270 });
    expect(placeAt(node)).toEqual(clear);
  });

  it("moves again as soon as a spot is clear", () => {
    const { label, node } = mounted();
    hudFrom = 100;
    label.show("x", { sx: 0, sy: 200 });
    label.show("x", { sx: 120, sy: 300 });
    label.show("x", { sx: 0, sy: 250 });
    expect(placeAt(node)).toEqual(offsetBy(0, 250 - 10 - LABEL.h));
  });

  it("hides the label when more than 30 percent of it would be covered", () => {
    const { label, node } = mounted();
    hudFrom = 0;
    label.show("x", { sx: 400, sy: 300 });
    expect(node.hidden).toBe(true);
    hudFrom = Infinity;
    label.show("x", { sx: 400, sy: 300 });
    expect(node.hidden).toBe(false);
  });

  it("remembers the last shown spot while the label is hidden", () => {
    const { label, node } = mounted();
    hudFrom = 300;
    label.show("x", { sx: 100, sy: 300 });
    hudFrom = 0;
    label.show("x", { sx: 120, sy: 300 });
    expect(node.hidden).toBe(true);
    hudFrom = 230;
    label.show("x", { sx: 240, sy: 300 });
    expect(node.hidden).toBe(false);
    expect(placeAt(node)).toEqual(offsetBy(100, 300 - 10 - LABEL.h));
  });

  it("pulls the label inside the canvas when no spot is clear", () => {
    const { label, node } = mounted();
    hudFrom = 790;
    label.show("x", { sx: 790, sy: 595 });
    expect(placeAt(node)).toEqual(offsetBy(790 - LABEL.w, 595 - 10 - LABEL.h));
    label.show("x", { sx: 900, sy: 900 });
    expect(placeAt(node)).toEqual(offsetBy(CANVAS.w - LABEL.w, CANVAS.h - LABEL.h));
    label.show("x", { sx: -50, sy: -50 });
    expect(placeAt(node)).toEqual(offsetBy(0, 0));
  });

  it("hides and disposes", () => {
    const { label, node } = mounted();
    label.show("x", { sx: 1, sy: 100 });
    label.hide();
    expect(node.hidden).toBe(true);
    label.dispose();
    expect(node.isConnected).toBe(false);
  });
});
