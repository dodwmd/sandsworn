// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HUD_COVER_SELECTORS, TIP_COVER_SELECTORS } from "../../src/game/hudCover";
import { mountHudRects } from "../../src/game/hudRects";

class FakeResizeObserver {
  static readonly all: FakeResizeObserver[] = [];
  readonly watched = new Set<Element>();
  observed = 0;
  constructor(readonly notify: () => void) {
    FakeResizeObserver.all.push(this);
  }
  observe(node: Element): void {
    this.observed += 1;
    this.watched.add(node);
  }
  unobserve(node: Element): void {
    this.watched.delete(node);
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

describe("the tip cover list", () => {
  it("adds the hint banner, the toast and the alert banner to the four HUD boxes and nothing else", () => {
    expect(TIP_COVER_SELECTORS).toEqual([
      ...HUD_COVER_SELECTORS,
      ".ui-hud-hint",
      ".ui-toast",
      ".ui-alert-banner",
    ]);
  });

  it("reports the hint banner box when the tip list is mounted and not for the plain list", () => {
    const root = hudRoot();
    root.append(cover(".ui-hud-hint", 700));
    expect(mountHudRects(root, TIP_COVER_SELECTORS).boxes()).toHaveLength(5);
    expect(mountHudRects(root, HUD_COVER_SELECTORS).boxes()).toHaveLength(4);
  });
});

describe("mountHudRects", () => {
  it("lists the box of every covering element and reads the layout once", () => {
    const hud = mountHudRects(hudRoot(), HUD_COVER_SELECTORS);
    expect(hud.boxes()).toHaveLength(HUD_COVER_SELECTORS.length);
    hud.boxes();
    hud.contains({ x: 1, y: 1 });
    expect(reads).toBe(HUD_COVER_SELECTORS.length);
  });

  it("contains a point on the edge of a box and not one outside every box", () => {
    const hud = mountHudRects(hudRoot(), HUD_COVER_SELECTORS);
    expect(hud.contains({ x: 50, y: 60 })).toBe(true);
    expect(hud.contains({ x: 0, y: 10 })).toBe(true);
    expect(hud.contains({ x: 75, y: 30 })).toBe(false);
    expect(hud.contains({ x: 25, y: 61 })).toBe(false);
    expect(hud.contains({ x: 25, y: 9 })).toBe(false);
    expect(hud.contains({ x: -1, y: 30 })).toBe(false);
  });

  it("reads again after the window resizes", () => {
    const hud = mountHudRects(hudRoot(), HUD_COVER_SELECTORS);
    hud.boxes();
    window.dispatchEvent(new Event("resize"));
    hud.boxes();
    expect(reads).toBe(2 * HUD_COVER_SELECTORS.length);
  });

  it("observes each element once however often the boxes are refreshed", () => {
    const hud = mountHudRects(hudRoot(), HUD_COVER_SELECTORS);
    hud.boxes();
    const [observer] = FakeResizeObserver.all;
    const once = observer.observed;
    observer.notify();
    hud.boxes();
    observer.notify();
    hud.boxes();
    expect(observer.observed).toBe(once);
  });

  it("stops watching an element that left the page", () => {
    const root = hudRoot();
    const hud = mountHudRects(root, HUD_COVER_SELECTORS);
    hud.boxes();
    const [observer] = FakeResizeObserver.all;
    root.querySelector(".ui-speed")?.remove();
    observer.notify();
    hud.boxes();
    expect(observer.watched.size).toBe(HUD_COVER_SELECTORS.length);
  });

  it("reads again after an observed element changes size", () => {
    const hud = mountHudRects(hudRoot(), HUD_COVER_SELECTORS);
    hud.boxes();
    const [observer] = FakeResizeObserver.all;
    expect(observer.watched.size).toBe(HUD_COVER_SELECTORS.length + 1);
    observer.notify();
    hud.boxes();
    expect(reads).toBe(2 * HUD_COVER_SELECTORS.length);
  });

  it("keeps looking until every covering element has been mounted", () => {
    const root = hudRoot(".ui-speed");
    const hud = mountHudRects(root, HUD_COVER_SELECTORS);
    expect(hud.boxes()).toHaveLength(HUD_COVER_SELECTORS.length - 1);
    root.append(cover(".ui-speed", 300));
    expect(hud.boxes()).toHaveLength(HUD_COVER_SELECTORS.length);
    hud.boxes();
    expect(reads).toBe(2 * HUD_COVER_SELECTORS.length - 1);
  });

  it("stops listening and observing when disposed", () => {
    const hud = mountHudRects(hudRoot(), HUD_COVER_SELECTORS);
    hud.boxes();
    hud.dispose();
    expect(FakeResizeObserver.all[0].watched.size).toBe(0);
    reads = 0;
    window.dispatchEvent(new Event("resize"));
    hud.boxes();
    expect(reads).toBe(0);
  });
});
