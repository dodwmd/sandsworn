// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { mountAlertBanner } from "../../src/ui/alertBanner";
import { mountObjectiveLine } from "../../src/ui/objectiveLine";
import { mountToast } from "../../src/ui/toast";

const laneOf = (root: HTMLElement): Element | undefined =>
  [...root.children].find((child) => child.classList.contains("ui-lane"));

describe("top-left lane", () => {
  it("holds the toast, banner, storm pill and objective box in one container", () => {
    const root = document.createElement("div");
    const parts = [
      mountToast(root),
      mountAlertBanner(root, () => undefined),
      mountToast(root, "ui-toast-storm"),
      mountObjectiveLine(root),
    ];
    expect(root.children).toHaveLength(1);
    expect(laneOf(root)?.children).toHaveLength(4);
    parts.forEach((part) => {
      part.dispose();
    });
  });

  it("leaves nothing behind once the last part is disposed", () => {
    const root = document.createElement("div");
    const first = mountToast(root);
    const second = mountToast(root, "ui-toast-storm");
    first.dispose();
    expect(laneOf(root)?.children).toHaveLength(1);
    second.dispose();
    expect(root.children).toHaveLength(0);
  });
});
