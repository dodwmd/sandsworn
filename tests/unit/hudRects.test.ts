// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HUD_COVER_SELECTORS } from "../../src/game/hudCover";
import { mountHudRects } from "../../src/game/hudRects";

class FakeResizeObserver {
  static readonly all: FakeResizeObserver[] = [];
  readonly watched = new Set<Element>();
  constructor(readonly notify: () => void) {
    FakeResizeObserver.all.push(this);
  }
  observe(node: Element): void {
    this.watched.add(node);
  }
  disconnect(): void {
    this.watched.clear();
  }
}

let reads = 0;

function cover(selector: string, left: number): HTMLElement {
  const node = document.createElement("div");
  node.className = selector.slice(1);
  node.getBoundingClientRect = () => {
    reads += 1;
    return { left, top: 10, right: left + 50, bottom: 60 } as DOMRect;
  };
  return node;
}

function hudRoot(skip = ""): HTMLElement {
  const root = document.createElement("div");
  HUD_COVER_SELECTORS.forEach((selector, index) => {
    if (selector !== skip) root.append(cover(selector, index * 100));
  });
  document.body.append(root);
  return root;
}

beforeEach(() => {
  reads = 0;
  FakeResizeObserver.all.length = 0;
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe("mountHudRects", () => {
  it("lists the box of every covering element and reads the layout once", () => {
    const hud = mountHudRects(hudRoot());
    expect(hud.boxes()).toHaveLength(HUD_COVER_SELECTORS.length);
    hud.boxes();
    hud.contains({ x: 1, y: 1 });
    expect(reads).toBe(HUD_COVER_SELECTORS.length);
  });

  it("contains a point on the edge of a box and not one outside every box", () => {
    const hud = mountHudRects(hudRoot());
    expect(hud.contains({ x: 50, y: 60 })).toBe(true);
    expect(hud.contains({ x: 0, y: 10 })).toBe(true);
    expect(hud.contains({ x: 75, y: 30 })).toBe(false);
    expect(hud.contains({ x: 25, y: 61 })).toBe(false);
    expect(hud.contains({ x: 25, y: 9 })).toBe(false);
    expect(hud.contains({ x: -1, y: 30 })).toBe(false);
  });

  it("reads again after the window resizes", () => {
    const hud = mountHudRects(hudRoot());
    hud.boxes();
    window.dispatchEvent(new Event("resize"));
    hud.boxes();
    expect(reads).toBe(2 * HUD_COVER_SELECTORS.length);
  });

  it("reads again after an observed element changes size", () => {
    const hud = mountHudRects(hudRoot());
    hud.boxes();
    const [observer] = FakeResizeObserver.all;
    expect(observer.watched.size).toBe(HUD_COVER_SELECTORS.length + 1);
    observer.notify();
    hud.boxes();
    expect(reads).toBe(2 * HUD_COVER_SELECTORS.length);
  });

  it("keeps looking until every covering element has been mounted", () => {
    const root = hudRoot(".ui-speed");
    const hud = mountHudRects(root);
    expect(hud.boxes()).toHaveLength(HUD_COVER_SELECTORS.length - 1);
    root.append(cover(".ui-speed", 300));
    expect(hud.boxes()).toHaveLength(HUD_COVER_SELECTORS.length);
    hud.boxes();
    expect(reads).toBe(2 * HUD_COVER_SELECTORS.length - 1);
  });

  it("stops listening and observing when disposed", () => {
    const hud = mountHudRects(hudRoot());
    hud.boxes();
    hud.dispose();
    expect(FakeResizeObserver.all[0].watched.size).toBe(0);
    reads = 0;
    window.dispatchEvent(new Event("resize"));
    hud.boxes();
    expect(reads).toBe(0);
  });
});
