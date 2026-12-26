// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import { showError } from "../../src/ui/errorScreen";

let root: HTMLElement;

beforeEach(() => {
  document.body.replaceChildren();
  root = document.createElement("div");
  document.body.append(root);
});

describe("showError", () => {
  it("renders the message as an alert, replacing prior content", () => {
    root.textContent = "old";
    showError(root, "WebGL is unavailable");
    const alert = root.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain("WebGL is unavailable");
    expect(root.textContent).not.toContain("old");
  });

  it("renders the message as text, not markup", () => {
    showError(root, "<b>bad</b>");
    expect(root.querySelector("b")).toBeNull();
    expect(root.textContent).toContain("<b>bad</b>");
  });

  it("removes the screen on dispose", () => {
    const dispose = showError(root, "x");
    dispose();
    expect(root.children).toHaveLength(0);
  });
});
