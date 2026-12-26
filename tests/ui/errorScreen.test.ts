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
    showError(root, "Heading", "WebGL is unavailable");
    const alert = root.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain("WebGL is unavailable");
    expect(root.textContent).not.toContain("old");
  });

  it("renders the message as text, not markup", () => {
    showError(root, "Heading", "<b>bad</b>");
    expect(root.querySelector("b")).toBeNull();
    expect(root.textContent).toContain("<b>bad</b>");
  });

  it("shows the heading it is given", () => {
    showError(root, "Stopped unexpectedly", "x");
    expect(root.querySelector("h1")?.textContent).toBe("Stopped unexpectedly");
  });

  it("removes the screen on dispose", () => {
    const dispose = showError(root, "Heading", "x");
    dispose();
    expect(root.children).toHaveLength(0);
  });
});
