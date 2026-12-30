// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CONTROL_GUIDE } from "../../src/ui/controlGuide";
import { mountHelpOverlay } from "../../src/ui/helpOverlay";
import { typeKey } from "./support/pointerFixture";

let root: HTMLElement;
let dispose: () => void;

beforeEach(() => {
  root = document.createElement("div");
  document.body.append(root);
  dispose = mountHelpOverlay(root, CONTROL_GUIDE);
});

afterEach(() => {
  dispose();
  document.body.replaceChildren();
});

function found(selector: string): HTMLButtonElement {
  const node = root.querySelector<HTMLButtonElement>(selector);
  if (!node) throw new Error(`missing ${selector}`);
  return node;
}

const dialog = (): HTMLElement => found('[role="dialog"]');
const toggle = (): HTMLButtonElement => found(".ui-help-toggle");
const closeButton = (): HTMLButtonElement => found(".ui-help-close");

describe("help overlay", () => {
  it("starts closed with a labelled toggle button", () => {
    expect(dialog().hidden).toBe(true);
    expect(toggle().getAttribute("aria-expanded")).toBe("false");
    expect(toggle().getAttribute("aria-label")).toBe("How to play");
  });

  it("renders every guide row", () => {
    const count = CONTROL_GUIDE.reduce((sum, section) => sum + section.rows.length, 0);
    expect(dialog().querySelectorAll("dt")).toHaveLength(count);
    expect(dialog().querySelectorAll("dd")).toHaveLength(count);
  });

  it("keeps the heading and Close outside the scrolling body", () => {
    const body = found(".ui-help-body");
    expect(body.querySelectorAll("section")).toHaveLength(CONTROL_GUIDE.length);
    expect(body.contains(closeButton())).toBe(false);
    expect(body.contains(found("h2"))).toBe(false);
    expect(closeButton().parentElement).toBe(dialog());
  });

  it("flags the scrolling body, not the dialog or Close, when it overflows", () => {
    const body = found(".ui-help-body");
    Object.defineProperty(body, "scrollHeight", { value: 900 });
    Object.defineProperty(body, "clientHeight", { value: 200 });
    body.dispatchEvent(new Event("scroll"));
    expect(body.hasAttribute("data-more-below")).toBe(true);
    expect(dialog().hasAttribute("data-more-below")).toBe(false);
    expect(closeButton().hasAttribute("data-more-below")).toBe(false);
  });

  it("stops following the body scroll after dispose", () => {
    const body = found(".ui-help-body");
    Object.defineProperty(body, "scrollHeight", { value: 900 });
    Object.defineProperty(body, "clientHeight", { value: 200 });
    dispose();
    body.dispatchEvent(new Event("scroll"));
    expect(body.hasAttribute("data-more-below")).toBe(false);
  });

  it("links the dialog, its heading and the toggle for assistive tech", () => {
    const heading = found("h2");
    expect(heading.id).not.toBe("");
    expect(dialog().getAttribute("aria-labelledby")).toBe(heading.id);
    expect(dialog().id).not.toBe("");
    expect(toggle().getAttribute("aria-controls")).toBe(dialog().id);
  });

  it.each([
    ["?", "Minus", { shiftKey: true }],
    ["F1", "F1", {}],
  ])("typing %s (code %s) opens and closes it", (key, code, options) => {
    typeKey(key, code, options);
    expect(dialog().hidden).toBe(false);
    expect(toggle().getAttribute("aria-expanded")).toBe("true");
    typeKey(key, code, options);
    expect(dialog().hidden).toBe(true);
  });

  it("leaves H to the hold order", () => {
    typeKey("h", "KeyH");
    typeKey("H", "KeyH", { shiftKey: true });
    expect(dialog().hidden).toBe(true);
  });

  it("focuses Close without scrolling the dialog", () => {
    const focus = vi.spyOn(closeButton(), "focus");
    toggle().click();
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  });

  it("Escape closes it and does nothing while closed", () => {
    typeKey("Escape");
    expect(dialog().hidden).toBe(true);
    expect(document.activeElement).not.toBe(toggle());
    typeKey("?");
    typeKey("Escape");
    expect(dialog().hidden).toBe(true);
    expect(document.activeElement).toBe(toggle());
  });

  it("the toggle and close buttons work and focus follows", () => {
    toggle().click();
    expect(dialog().hidden).toBe(false);
    expect(document.activeElement).toBe(closeButton());
    closeButton().click();
    expect(dialog().hidden).toBe(true);
    expect(document.activeElement).toBe(toggle());
  });

  it("dispose removes the nodes and the key listener", () => {
    const detachedDialog = dialog();
    const detachedToggle = toggle();
    dispose();
    expect(root.children).toHaveLength(0);
    typeKey("?");
    expect(detachedDialog.hidden).toBe(true);
    detachedToggle.click();
    expect(detachedDialog.hidden).toBe(true);
  });
});
