import { describe, expect, it } from "vitest";
import { EXPLORED, Fog, HIDDEN, VISIBLE } from "../../src/sim/fog";

describe("Fog", () => {
  it("marks cells inside the radius visible", () => {
    const fog = new Fog(10, 10, 1);
    fog.update([{ x: 5, y: 5, radius: 2 }]);
    expect(fog.stateAt(0, 5, 5)).toBe(VISIBLE);
    expect(fog.stateAt(0, 7, 5)).toBe(VISIBLE);
    expect(fog.isVisible(0, 5, 6)).toBe(true);
  });

  it("uses integer squared distance so corners outside the circle stay hidden", () => {
    const fog = new Fog(10, 10, 1);
    fog.update([{ x: 5, y: 5, radius: 2 }]);
    expect(fog.stateAt(0, 7, 7)).toBe(HIDDEN);
    expect(fog.stateAt(0, 8, 5)).toBe(HIDDEN);
  });

  it("turns cells explored once the viewer leaves", () => {
    const fog = new Fog(10, 10, 1);
    fog.update([{ x: 2, y: 2, radius: 1 }]);
    fog.update([{ x: 8, y: 8, radius: 1 }]);
    expect(fog.stateAt(0, 2, 2)).toBe(EXPLORED);
    expect(fog.isVisible(0, 2, 2)).toBe(false);
    expect(fog.stateAt(0, 8, 8)).toBe(VISIBLE);
  });

  it("keeps never-seen cells hidden", () => {
    const fog = new Fog(10, 10, 1);
    fog.update([{ x: 2, y: 2, radius: 1 }]);
    expect(fog.stateAt(0, 9, 9)).toBe(HIDDEN);
  });

  it("clips vision at grid edges", () => {
    const fog = new Fog(4, 4, 1);
    fog.update([{ x: 0, y: 0, radius: 3 }]);
    expect(fog.stateAt(0, 0, 0)).toBe(VISIBLE);
    expect(fog.stateAt(0, 3, 0)).toBe(VISIBLE);
    expect(fog.stateAt(0, 4, 0)).toBe(HIDDEN);
    expect(fog.stateAt(0, -1, 0)).toBe(HIDDEN);
  });

  it("is deterministic", () => {
    const viewers = [
      { x: 3, y: 4, radius: 3 },
      { x: 7, y: 1, radius: 2 },
    ];
    const a = new Fog(10, 10, 1);
    const b = new Fog(10, 10, 1);
    a.update(viewers);
    b.update(viewers);
    expect(a.cells(0)).toEqual(b.cells(0));
  });

  it("tracks players independently", () => {
    const fog = new Fog(6, 6, 2);
    fog.update([{ x: 1, y: 1, radius: 1 }], 1);
    expect(fog.isVisible(1, 1, 1)).toBe(true);
    expect(fog.isVisible(0, 1, 1)).toBe(false);
  });
});
