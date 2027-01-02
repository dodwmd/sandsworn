import { describe, expect, it } from "vitest";
import { MAX_VIBRATION, Vibration, VIBRATION_RADIUS } from "../../src/sim/wyrm/vibration";

describe("Vibration", () => {
  it("starts silent", () => {
    const v = new Vibration(8, 8);
    expect(v.at(3, 3)).toBe(0);
    expect(v.strongest().value).toBe(0);
  });

  it("emit raises the origin by strength and falls off by one per step", () => {
    const v = new Vibration(16, 16);
    v.emit(8, 8, 10);
    expect(v.at(8, 8)).toBe(10);
    expect(v.at(9, 8)).toBe(9);
    expect(v.at(8, 6)).toBe(8);
    expect(v.at(9, 9)).toBe(8);
  });

  it("does not spread beyond the radius", () => {
    const v = new Vibration(32, 32);
    v.emit(16, 16, 100);
    expect(v.at(16 + VIBRATION_RADIUS, 16)).toBeGreaterThan(0);
    expect(v.at(16 + VIBRATION_RADIUS + 1, 16)).toBe(0);
  });

  it("clips at map edges without throwing", () => {
    const v = new Vibration(4, 4);
    v.emit(0, 0, 5);
    expect(v.at(0, 0)).toBe(5);
    expect(v.at(3, 3)).toBe(0);
  });

  it("does not wrap writes into adjacent rows at the right edge", () => {
    const v = new Vibration(4, 4);
    v.emit(3, 0, 5);
    expect(Array.from(v.cells)).toEqual([2, 3, 4, 5, 1, 2, 3, 4, 0, 1, 2, 3, 0, 0, 1, 2]);
  });

  it("does not wrap writes into adjacent rows at the left edge", () => {
    const v = new Vibration(4, 4);
    v.emit(0, 1, 5);
    expect(Array.from(v.cells)).toEqual([4, 3, 2, 1, 5, 4, 3, 2, 4, 3, 2, 1, 3, 2, 1, 0]);
  });

  it("uses a custom radius", () => {
    const v = new Vibration(16, 16, { radius: 2 });
    v.emit(8, 8, 100);
    expect(v.at(10, 8)).toBe(98);
    expect(v.at(11, 8)).toBe(0);
  });

  it("uses a custom cap", () => {
    const v = new Vibration(8, 8, { maxVibration: 12 });
    v.emit(4, 4, 10);
    v.emit(4, 4, 10);
    expect(v.at(4, 4)).toBe(12);
    expect(v.at(5, 4)).toBe(12);
  });

  it("reports silence as a zero-valued peak at the origin", () => {
    expect(new Vibration(8, 8).strongest()).toEqual({ x: 0, y: 0, value: 0 });
  });

  it("ignores out of bounds emitters", () => {
    const v = new Vibration(4, 4);
    v.emit(-1, 2, 5);
    expect(v.strongest().value).toBe(0);
  });

  it("rock emitters make no vibration", () => {
    const v = new Vibration(8, 8);
    v.emit(4, 4, 10, true);
    expect(v.strongest().value).toBe(0);
  });

  it("accumulates repeated emits and never exceeds the cap", () => {
    const v = new Vibration(8, 8);
    v.emit(4, 4, 10);
    v.emit(4, 4, 10);
    expect(v.at(4, 4)).toBe(20);
    for (let i = 0; i < 1000; i++) v.emit(4, 4, 1000);
    expect(v.at(4, 4)).toBe(MAX_VIBRATION);
    expect(v.at(5, 4)).toBeLessThanOrEqual(MAX_VIBRATION);
  });

  it("decay reduces every cell and clamps at zero", () => {
    const v = new Vibration(8, 8);
    v.emit(4, 4, 3);
    v.decay();
    expect(v.at(4, 4)).toBe(2);
    expect(v.at(5, 4)).toBe(1);
    v.decay();
    v.decay();
    v.decay();
    expect(v.strongest().value).toBe(0);
    expect(v.at(4, 4)).toBe(0);
  });

  it("strongest returns the maximum cell", () => {
    const v = new Vibration(8, 8);
    v.emit(2, 2, 5);
    v.emit(6, 5, 9);
    expect(v.strongest()).toEqual({ x: 6, y: 5, value: 9 });
  });

  it.each([
    [4, 12, 3, 11],
    [12, 4, 11, 3],
  ])("strongest scans a %i by %i grid to its far corner", (width, height, x, y) => {
    const v = new Vibration(width, height);
    v.cells[y * width + x] = 7;
    expect(v.strongest()).toEqual({ x, y, value: 7 });
  });

  it("strongest breaks ties by lowest index", () => {
    const v = new Vibration(8, 8);
    v.emit(6, 6, 5);
    v.emit(1, 1, 5);
    expect(v.strongest()).toEqual({ x: 1, y: 1, value: 5 });
  });

  it("identical call sequences give identical arrays", () => {
    const run = (): number[] => {
      const v = new Vibration(16, 16);
      for (let i = 0; i < 50; i++) {
        v.emit((i * 7) % 16, (i * 3) % 16, 5 + (i % 9));
        if (i % 4 === 0) v.decay();
      }
      return Array.from(v.cells);
    };
    expect(run()).toEqual(run());
  });
});
