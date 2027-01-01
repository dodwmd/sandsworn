// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { mountToast } from "../../src/ui/toast";

describe("the toast pill", () => {
  it("is hidden right after mount, before any message", () => {
    const root = document.createElement("div");
    mountToast(root);
    expect(root.querySelector<HTMLElement>(".ui-toast")?.hidden).toBe(true);
  });

  it("shows a message and hides again when it is cleared", () => {
    const root = document.createElement("div");
    const toast = mountToast(root);
    const pill = root.querySelector<HTMLElement>(".ui-toast");
    toast.show("Power Plant ready");
    expect(pill?.hidden).toBe(false);
    expect(pill?.textContent).toBe("Power Plant ready");
    toast.show("");
    expect(pill?.hidden).toBe(true);
  });
});
