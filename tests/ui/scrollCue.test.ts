// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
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
});
