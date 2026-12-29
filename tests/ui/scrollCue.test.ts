// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { attachScrollCue } from "../../src/ui/scrollCue";

function scrollable(scrollHeight: number, clientHeight: number): HTMLElement {
  const node = document.createElement("div");
  document.body.append(node);
  Object.defineProperty(node, "scrollHeight", { value: scrollHeight });
  Object.defineProperty(node, "clientHeight", { value: clientHeight });
  return node;
}

afterEach(() => {
  document.body.replaceChildren();
});

class FakeResizeObserver {
  static readonly live = new Set<FakeResizeObserver>();
  constructor(readonly callback: () => void) {}
  observe(): void {
    FakeResizeObserver.live.add(this);
  }
  disconnect(): void {
    FakeResizeObserver.live.delete(this);
  }
}

describe("scroll cue", () => {
  it("flags more below when content overflows at rest", () => {
    const node = scrollable(300, 100);
    attachScrollCue(node).refresh();
    expect(node.hasAttribute("data-more-below")).toBe(true);
    expect(node.hasAttribute("data-more-above")).toBe(false);
  });

  it("flags nothing when the content fits", () => {
    const node = scrollable(100, 100);
    attachScrollCue(node).refresh();
    expect(node.hasAttribute("data-more-below")).toBe(false);
    expect(node.hasAttribute("data-more-above")).toBe(false);
  });

  it("follows the scroll position and flags more above after scrolling down", () => {
    const node = scrollable(300, 100);
    attachScrollCue(node).refresh();
    node.scrollTop = 100;
    node.dispatchEvent(new Event("scroll"));
    expect(node.hasAttribute("data-more-above")).toBe(true);
    expect(node.hasAttribute("data-more-below")).toBe(true);
    node.scrollTop = 200;
    node.dispatchEvent(new Event("scroll"));
    expect(node.hasAttribute("data-more-below")).toBe(false);
  });

  it("stops following the scroll after dispose", () => {
    const node = scrollable(300, 100);
    const cue = attachScrollCue(node);
    cue.dispose();
    node.dispatchEvent(new Event("scroll"));
    expect(node.hasAttribute("data-more-below")).toBe(false);
  });

  it("treats exactly one pixel of slack as no overflow", () => {
    const node = scrollable(101, 100);
    attachScrollCue(node).refresh();
    expect(node.hasAttribute("data-more-below")).toBe(false);
    node.scrollTop = 1;
    node.dispatchEvent(new Event("scroll"));
    expect(node.hasAttribute("data-more-above")).toBe(false);
  });

  it("refreshes when rows are added and stops after dispose", async () => {
    const node = scrollable(300, 100);
    const cue = attachScrollCue(node);
    node.append(document.createElement("p"));
    await Promise.resolve();
    expect(node.hasAttribute("data-more-below")).toBe(true);
    cue.dispose();
    node.removeAttribute("data-more-below");
    node.append(document.createElement("p"));
    await Promise.resolve();
    expect(node.hasAttribute("data-more-below")).toBe(false);
  });

  it("observes its size and disconnects on dispose", () => {
    vi.stubGlobal("ResizeObserver", FakeResizeObserver);
    const cue = attachScrollCue(scrollable(300, 100));
    expect(FakeResizeObserver.live.size).toBe(1);
    cue.dispose();
    expect(FakeResizeObserver.live.size).toBe(0);
    vi.unstubAllGlobals();
  });
});
