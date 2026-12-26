import { describe, expect, it } from "vitest";
import { EXPLORED, HIDDEN, VISIBLE, type FogState } from "../../src/shared/fogState";
import { Fog } from "../../src/sim/fog";

const snapshot = (fog: Fog, player: number, width: number, height: number): FogState[] =>
  Array.from({ length: width * height }, (_, i) =>
    fog.stateAt(player, i % width, Math.floor(i / width)),
  );

const circleSnapshot = (
  width: number,
  height: number,
  viewers: { x: number; y: number; radius: number }[],
): FogState[] =>
  Array.from({ length: width * height }, (_, i) => {
    const x = i % width;
    const y = Math.floor(i / width);
    const inside = viewers.some((v) => (x - v.x) ** 2 + (y - v.y) ** 2 <= v.radius ** 2);
    return inside ? VISIBLE : HIDDEN;
  });

describe("Fog", () => {
  it("marks cells inside the radius visible", () => {
    const fog = new Fog(10, 10, 1);
    fog.update(0, [{ x: 5, y: 5, radius: 2 }]);
    expect(fog.stateAt(0, 5, 5)).toBe(VISIBLE);
    expect(fog.stateAt(0, 7, 5)).toBe(VISIBLE);
    expect(fog.isVisible(0, 5, 6)).toBe(true);
  });

  it("uses integer squared distance so corners outside the circle stay hidden", () => {
    const fog = new Fog(10, 10, 1);
    fog.update(0, [{ x: 5, y: 5, radius: 2 }]);
    expect(fog.stateAt(0, 7, 7)).toBe(HIDDEN);
    expect(fog.stateAt(0, 8, 5)).toBe(HIDDEN);
  });

  it("turns cells explored once the viewer leaves and keeps them explored", () => {
    const fog = new Fog(10, 10, 1);
    fog.update(0, [{ x: 2, y: 2, radius: 1 }]);
    fog.update(0, [{ x: 8, y: 8, radius: 1 }]);
    expect(fog.stateAt(0, 2, 2)).toBe(EXPLORED);
    expect(fog.isVisible(0, 2, 2)).toBe(false);
    expect(fog.stateAt(0, 8, 8)).toBe(VISIBLE);
    fog.update(0, [{ x: 8, y: 8, radius: 1 }]);
    expect(fog.stateAt(0, 2, 2)).toBe(EXPLORED);
    expect(fog.stateAt(0, 8, 8)).toBe(VISIBLE);
  });

  it("keeps a cell visible across consecutive updates that both cover it", () => {
    const fog = new Fog(10, 10, 1);
    fog.update(0, [{ x: 4, y: 4, radius: 2 }]);
    fog.update(0, [{ x: 5, y: 4, radius: 2 }]);
    expect(fog.stateAt(0, 5, 4)).toBe(VISIBLE);
    expect(fog.stateAt(0, 3, 4)).toBe(VISIBLE);
    expect(fog.stateAt(0, 2, 4)).toBe(EXPLORED);
  });

  it("keeps never-seen cells hidden", () => {
    const fog = new Fog(10, 10, 1);
    fog.update(0, [{ x: 2, y: 2, radius: 1 }]);
    expect(fog.stateAt(0, 9, 9)).toBe(HIDDEN);
  });

  it("clips vision at left, right and bottom edges without wrapping rows", () => {
    const viewers = [
      { x: 0, y: 0, radius: 3 },
      { x: 3, y: 0, radius: 3 },
      { x: 0, y: 3, radius: 3 },
    ];
    for (const viewer of viewers) {
      const fog = new Fog(4, 4, 1);
      fog.update(0, [viewer]);
      expect(snapshot(fog, 0, 4, 4)).toEqual(circleSnapshot(4, 4, [viewer]));
    }
    const fog = new Fog(4, 4, 1);
    fog.update(0, [{ x: 0, y: 0, radius: 3 }]);
    expect(fog.stateAt(0, 3, 1)).toBe(HIDDEN);
    const right = new Fog(4, 4, 1);
    right.update(0, [{ x: 3, y: 0, radius: 3 }]);
    expect(right.stateAt(0, 0, 1)).toBe(HIDDEN);
    expect(right.stateAt(0, -1, 0)).toBe(HIDDEN);
  });

  it("reports out-of-bounds cells hidden even when the cell they would alias is visible", () => {
    const fog = new Fog(4, 4, 1);
    fog.update(0, [{ x: 0, y: 1, radius: 0 }]);
    expect(fog.stateAt(0, 0, 1)).toBe(VISIBLE);
    expect(fog.stateAt(0, 4, 0)).toBe(HIDDEN);
    expect(fog.stateAt(0, -1, 0)).toBe(HIDDEN);
    expect(fog.stateAt(0, 0, -1)).toBe(HIDDEN);
    const bottom = new Fog(4, 4, 1);
    bottom.update(0, [{ x: 0, y: 0, radius: 0 }]);
    expect(bottom.stateAt(0, 0, 4)).toBe(HIDDEN);
  });

  it("is deterministic", () => {
    const viewers = [
      { x: 3, y: 4, radius: 3 },
      { x: 7, y: 1, radius: 2 },
    ];
    const a = new Fog(10, 10, 1);
    const b = new Fog(10, 10, 1);
    a.update(0, viewers);
    b.update(0, viewers);
    expect(snapshot(a, 0, 10, 10)).toEqual(snapshot(b, 0, 10, 10));
  });

  it("tracks players independently", () => {
    const fog = new Fog(6, 6, 2);
    fog.update(1, [{ x: 1, y: 1, radius: 1 }]);
    expect(fog.isVisible(1, 1, 1)).toBe(true);
    expect(fog.isVisible(0, 1, 1)).toBe(false);
  });

  it("leaves other players untouched when one player updates", () => {
    const fog = new Fog(6, 6, 2);
    fog.update(1, [{ x: 1, y: 1, radius: 1 }]);
    fog.update(0, [{ x: 4, y: 4, radius: 1 }]);
    expect(fog.stateAt(1, 1, 1)).toBe(VISIBLE);
    expect(fog.stateAt(0, 4, 4)).toBe(VISIBLE);
  });

  it("rejects unknown players", () => {
    const fog = new Fog(6, 6, 2);
    expect(() => {
      fog.update(2, []);
    }).toThrow(RangeError);
    expect(() => {
      fog.update(-1, []);
    }).toThrow(RangeError);
    expect(() => fog.stateAt(2, 0, 0)).toThrow(RangeError);
    expect(() => fog.stateAt(-1, 0, 0)).toThrow(RangeError);
    expect(() => fog.stateAt(99, -1, 0)).toThrow(RangeError);
  });

  describe("snapshotGrid", () => {
    it("returns a Uint8Array matching stateAt on a non-square map", () => {
      const fog = new Fog(7, 4, 1);
      fog.update(0, [{ x: 5, y: 1, radius: 1 }]);
      const grid = fog.snapshotGrid(0);
      expect(grid).toBeInstanceOf(Uint8Array);
      expect(grid).toHaveLength(28);
      expect(Array.from(grid)).toEqual(snapshot(fog, 0, 7, 4));
      expect(grid[1 * 7 + 5]).toBe(VISIBLE);
    });

    it("returns a copy so mutating it leaves the fog unchanged", () => {
      const fog = new Fog(5, 3, 1);
      fog.update(0, [{ x: 2, y: 1, radius: 1 }]);
      const before = snapshot(fog, 0, 5, 3);
      fog.snapshotGrid(0).fill(HIDDEN);
      expect(snapshot(fog, 0, 5, 3)).toEqual(before);
      fog.snapshotGrid(0)[0] = VISIBLE;
      expect(fog.stateAt(0, 0, 0)).toBe(HIDDEN);
    });

    it("returns each player's own grid", () => {
      const fog = new Fog(6, 3, 2);
      fog.update(1, [{ x: 4, y: 2, radius: 0 }]);
      expect(fog.snapshotGrid(0).every((cell) => cell === HIDDEN)).toBe(true);
      expect(fog.snapshotGrid(1)[2 * 6 + 4]).toBe(VISIBLE);
    });

    it("reflects visible then explored across updates", () => {
      const fog = new Fog(6, 3, 1);
      fog.update(0, [{ x: 1, y: 1, radius: 0 }]);
      expect(fog.snapshotGrid(0)[1 * 6 + 1]).toBe(VISIBLE);
      fog.update(0, []);
      expect(fog.snapshotGrid(0)[1 * 6 + 1]).toBe(EXPLORED);
    });

    it.each([-1, 2])("throws RangeError for unknown player %i", (player) => {
      expect(() => new Fog(4, 4, 2).snapshotGrid(player)).toThrow(RangeError);
    });
  });
});
