import { describe, expect, it } from "vitest";
import { isDragBox } from "../../src/render/picking";

describe("isDragBox", () => {
  it("is false for a rectangle under 4 px in both axes", () => {
    expect(isDragBox({ x0: 10, y0: 20, x1: 13, y1: 23 })).toBe(false);
  });

  it("is true when either axis reaches 4 px", () => {
    expect(isDragBox({ x0: 10, y0: 20, x1: 14, y1: 21 })).toBe(true);
    expect(isDragBox({ x0: 10, y0: 20, x1: 11, y1: 24 })).toBe(true);
  });

  it("is true for a large rectangle drawn right to left and bottom to top", () => {
    expect(isDragBox({ x0: 100, y0: 90, x1: 20, y1: 30 })).toBe(true);
  });

  it("is false for a tiny rectangle drawn right to left and bottom to top", () => {
    expect(isDragBox({ x0: 13, y0: 23, x1: 10, y1: 20 })).toBe(false);
  });

  it("honours a custom threshold", () => {
    expect(isDragBox({ x0: 0, y0: 0, x1: 6, y1: 6 }, 8)).toBe(false);
  });
});
