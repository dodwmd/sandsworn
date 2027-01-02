// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { createOrderNotice } from "../../src/game/orderNotice";

const host = document.createElement("div");
document.body.append(host);
const label = (): HTMLElement | null => host.querySelector(".ui-order-notice");

afterEach(() => {
  host.replaceChildren();
});

describe("order notice", () => {
  it("is hidden until shown, then visible with its text", () => {
    const notice = createOrderNotice(host);
    expect(label()?.hidden).toBe(true);
    notice.show("Nope");
    expect(label()?.hidden).toBe(false);
    expect(label()?.textContent).toBe("Nope");
  });

  it("hides again once three seconds of steps have passed", () => {
    const notice = createOrderNotice(host);
    notice.show("Nope");
    notice.step(2.9);
    expect(label()?.hidden).toBe(false);
    notice.step(0.2);
    expect(label()?.hidden).toBe(true);
  });

  it("restarts the timer when shown again", () => {
    const notice = createOrderNotice(host);
    notice.show("One");
    notice.step(2);
    notice.show("Two");
    notice.step(2);
    expect(label()?.hidden).toBe(false);
  });

  it("ignores steps while hidden and removes its element on dispose", () => {
    const notice = createOrderNotice(host);
    notice.step(5);
    expect(label()?.hidden).toBe(true);
    notice.dispose();
    expect(label()).toBeNull();
  });
});
