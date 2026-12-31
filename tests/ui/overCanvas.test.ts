// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { HUD_COVER_SELECTORS } from "../../src/game/hudCover";
import { isOverCanvas } from "../../src/ui/overCanvas";
import { coverWithHud, createCanvas } from "./support/pointerFixture";

afterEach(() => {
  document.body.replaceChildren();
});

describe("isOverCanvas", () => {
  it("is true inside the canvas rectangle and false on every side outside it", () => {
    const canvas = createCanvas();
    expect(isOverCanvas(canvas, 10, 20)).toBe(true);
    expect(isOverCanvas(canvas, 809, 619)).toBe(true);
    expect(isOverCanvas(canvas, 9, 100)).toBe(false);
    expect(isOverCanvas(canvas, 100, 19)).toBe(false);
    expect(isOverCanvas(canvas, 810, 100)).toBe(false);
    expect(isOverCanvas(canvas, 100, 620)).toBe(false);
  });

  it("is false under each HUD element, with the edges of the element counting as inside it", () => {
    const canvas = createCanvas();
    for (const selector of HUD_COVER_SELECTORS) {
      const hud = coverWithHud(200, 200, 50, 40);
      hud.className = selector.slice(1);
      expect(isOverCanvas(canvas, 199, 220)).toBe(true);
      expect(isOverCanvas(canvas, 200, 220)).toBe(false);
      expect(isOverCanvas(canvas, 249, 220)).toBe(false);
      expect(isOverCanvas(canvas, 250, 220)).toBe(true);
      expect(isOverCanvas(canvas, 220, 199)).toBe(true);
      expect(isOverCanvas(canvas, 220, 200)).toBe(false);
      expect(isOverCanvas(canvas, 220, 239)).toBe(false);
      expect(isOverCanvas(canvas, 220, 240)).toBe(true);
      hud.remove();
    }
  });

  it("ignores elements that are not HUD", () => {
    const canvas = createCanvas();
    const other = coverWithHud(200, 200, 50, 40);
    other.className = "something-else";
    expect(isOverCanvas(canvas, 220, 220)).toBe(true);
  });
});
