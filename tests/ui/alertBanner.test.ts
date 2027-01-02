// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { mountAlertBanner } from "../../src/ui/alertBanner";

const banner = (root: HTMLElement): HTMLButtonElement | null =>
  root.querySelector<HTMLButtonElement>(".ui-alert-banner");

describe("the alert banner", () => {
  it("is hidden after mount and shows its text when set", () => {
    const root = document.createElement("div");
    const alert = mountAlertBanner(root, vi.fn());
    expect(banner(root)?.hidden).toBe(true);
    alert.show("Unit under attack");
    expect(banner(root)?.hidden).toBe(false);
    expect(banner(root)?.textContent).toBe("Unit under attack");
    alert.show("");
    expect(banner(root)?.hidden).toBe(true);
  });

  it("jumps when clicked", () => {
    const root = document.createElement("div");
    const onJump = vi.fn();
    mountAlertBanner(root, onJump).show("Base under attack");
    banner(root)?.click();
    expect(onJump).toHaveBeenCalledTimes(1);
  });

  it("removes itself and stops answering clicks on dispose", () => {
    const root = document.createElement("div");
    const onJump = vi.fn();
    const alert = mountAlertBanner(root, onJump);
    const node = banner(root);
    alert.dispose();
    node?.click();
    expect(banner(root)).toBeNull();
    expect(onJump).not.toHaveBeenCalled();
  });
});
