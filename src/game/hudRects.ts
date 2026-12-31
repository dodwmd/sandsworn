import type { Dispose } from "../ui/dom";

export interface HudBox {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export interface HudRects {
  boxes(): readonly HudBox[];
  contains(point: { readonly x: number; readonly y: number }): boolean;
  dispose: Dispose;
}

function boxOf(node: Element): HudBox {
  const { left, top, right, bottom } = node.getBoundingClientRect();
  return { left, top, right, bottom };
}

function coverNodes(root: HTMLElement, selectors: readonly string[]): Element[][] {
  return selectors.map((selector) => [...root.querySelectorAll(selector)]);
}

class CachedHudRects implements HudRects {
  private cached: HudBox[] = [];
  private stale = true;
  private readonly observed = new Set<Element>();
  private readonly lifetime = new AbortController();
  private readonly resizes = new ResizeObserver(() => {
    this.stale = true;
  });

  constructor(
    private readonly root: HTMLElement,
    private readonly selectors: readonly string[],
  ) {
    window.addEventListener(
      "resize",
      () => {
        this.stale = true;
      },
      { signal: this.lifetime.signal },
    );
    this.resizes.observe(root);
  }

  boxes(): readonly HudBox[] {
    if (this.stale) this.refresh();
    return this.cached;
  }

  contains(point: { readonly x: number; readonly y: number }): boolean {
    return this.boxes().some(
      (box) =>
        point.x >= box.left && point.x <= box.right && point.y >= box.top && point.y <= box.bottom,
    );
  }

  dispose(): void {
    this.lifetime.abort();
    this.resizes.disconnect();
  }

  private refresh(): void {
    const groups = coverNodes(this.root, this.selectors);
    const nodes = groups.flat();
    this.watch(new Set(nodes));
    this.cached = nodes.map(boxOf);
    this.stale = groups.some((group) => group.length === 0);
  }

  private watch(current: ReadonlySet<Element>): void {
    for (const node of this.observed) {
      if (current.has(node)) continue;
      this.resizes.unobserve(node);
      this.observed.delete(node);
    }
    for (const node of current) {
      if (this.observed.has(node)) continue;
      this.resizes.observe(node);
      this.observed.add(node);
    }
  }
}

export function mountHudRects(root: HTMLElement, selectors: readonly string[]): HudRects {
  return new CachedHudRects(root, selectors);
}
