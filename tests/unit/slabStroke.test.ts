import { describe, expect, it } from "vitest";
import { SlabStroke } from "../../src/game/slabStroke";

const at = (x: number, y: number): { x: number; y: number } => ({ x, y });

describe("slab stroke", () => {
  it("includes the pressed cell on the first reach and walks 4-connected from it", () => {
    const stroke = new SlabStroke(at(2, 2));
    expect(stroke.reach(at(4, 2), true)).toEqual([at(2, 2), at(3, 2), at(4, 2)]);
    expect(stroke.reach(at(4, 4), true)).toEqual([at(4, 3), at(4, 4)]);
  });

  it("reports nothing while off the visible area and restarts at the first visible cell", () => {
    const stroke = new SlabStroke(at(2, 2));
    expect(stroke.reach(at(3, 2), true)).toEqual([at(2, 2), at(3, 2)]);
    expect(stroke.reach(at(4, 2), false)).toEqual([]);
    expect(stroke.reach(null, true)).toEqual([]);
    expect(stroke.reach(at(8, 8), true)).toEqual([at(8, 8)]);
    expect(stroke.reach(at(8, 9), true)).toEqual([at(8, 9)]);
  });

  it("starts at the first visible cell when pressed off the map or left at once", () => {
    expect(new SlabStroke(undefined).reach(at(5, 5), true)).toEqual([at(5, 5)]);
    const left = new SlabStroke(at(1, 1));
    left.reach(at(9, 9), false);
    expect(left.reach(at(5, 5), true)).toEqual([at(5, 5)]);
  });

  it("counts the tiles laid", () => {
    const stroke = new SlabStroke(undefined);
    expect(stroke.laid).toBe(0);
    stroke.record();
    stroke.record();
    expect(stroke.laid).toBe(2);
  });
});
