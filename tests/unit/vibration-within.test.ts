import { describe, expect, it } from "vitest";
import { Vibration } from "../../src/sim/wyrm/vibration";

function withCell(x: number, y: number, value: number, size = 12): Vibration {
  const v = new Vibration(size, size);
  v.cells[y * size + x] = value;
  return v;
}

describe("Vibration.strongestWithin", () => {
  it("reports silence when nothing is in range", () => {
    expect(new Vibration(8, 8).strongestWithin(4, 4, 3)).toEqual({ x: 0, y: 0, value: 0 });
    expect(withCell(9, 9, 50).strongestWithin(4, 4, 3).value).toBe(0);
  });

  it.each([
    ["left", 2, 6],
    ["right", 8, 6],
    ["up", 5, 3],
    ["down", 5, 9],
    ["top left corner", 2, 3],
    ["bottom right corner", 8, 9],
  ])("includes a peak on the %s edge of the window", (_name, x, y) => {
    expect(withCell(x, y, 7).strongestWithin(5, 6, 3)).toEqual({ x, y, value: 7 });
  });

  it.each([
    ["left", 1, 6],
    ["right", 9, 6],
    ["up", 5, 2],
    ["down", 5, 10],
  ])("excludes a peak one tile past the %s edge", (_name, x, y) => {
    expect(withCell(x, y, 7).strongestWithin(5, 6, 3).value).toBe(0);
  });

  it("picks the strongest cell inside the window, not the one outside", () => {
    const v = withCell(6, 6, 4);
    v.cells[6 * 12 + 11] = 90;
    expect(v.strongestWithin(5, 6, 3)).toEqual({ x: 6, y: 6, value: 4 });
  });

  it("breaks a tie on the first cell in grid order inside the window", () => {
    const v = withCell(7, 4, 9);
    v.cells[8 * 12 + 3] = 9;
    expect(v.strongestWithin(5, 6, 3)).toEqual({ x: 7, y: 4, value: 9 });
  });

  it("clips the window at every grid border", () => {
    const v = withCell(0, 0, 3);
    expect(v.strongestWithin(1, 1, 5)).toEqual({ x: 0, y: 0, value: 3 });
    const far = withCell(11, 11, 3);
    expect(far.strongestWithin(10, 10, 5)).toEqual({ x: 11, y: 11, value: 3 });
  });

  it("matches strongest when the window covers the grid", () => {
    const v = new Vibration(8, 8);
    v.emit(2, 2, 5);
    v.emit(6, 5, 9);
    expect(v.strongestWithin(4, 4, 8)).toEqual(v.strongest());
  });

  it("with a range of zero looks at its own cell only", () => {
    const v = withCell(4, 4, 6);
    expect(v.strongestWithin(4, 4, 0)).toEqual({ x: 4, y: 4, value: 6 });
    expect(v.strongestWithin(5, 4, 0).value).toBe(0);
  });
});
