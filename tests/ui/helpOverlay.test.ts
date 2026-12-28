// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CONTROL_GUIDE } from "../../src/ui/controlGuide";
import { mountHelpOverlay } from "../../src/ui/helpOverlay";
import { press } from "./support/pointerFixture";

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

  it.each(["KeyH", "Slash"])("%s opens and closes it", (code) => {
    press(code);
    expect(dialog().hidden).toBe(false);
    expect(toggle().getAttribute("aria-expanded")).toBe("true");
    press(code);
    expect(dialog().hidden).toBe(true);
  });

  it("Escape closes it and does nothing while closed", () => {
    press("Escape");
    expect(dialog().hidden).toBe(true);
    expect(document.activeElement).not.toBe(toggle());
    press("KeyH");
    press("Escape");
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
    press("KeyH");
    expect(detachedDialog.hidden).toBe(true);
    detachedToggle.click();
    expect(detachedDialog.hidden).toBe(true);
  });
});
