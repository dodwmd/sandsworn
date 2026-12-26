import { describe, expect, it } from "vitest";
import { ONE, fromInt, toInt, fmul, fdiv, fsqrt, flerp, fdist2, isqrt } from "../../src/sim/fixed";

describe("fixed-point 16.16", () => {
  it("converts ints", () => {
    expect(fromInt(3)).toBe(3 * ONE);
    expect(toInt(fromInt(7) + ONE / 2)).toBe(7);
    expect(toInt(fromInt(-2))).toBe(-2);
  });
  it("multiplies exactly for representable values", () => {
    expect(fmul(fromInt(3), fromInt(4))).toBe(fromInt(12));
    expect(fmul(ONE / 2, ONE / 2)).toBe(ONE / 4);
    expect(fmul(fromInt(-3), fromInt(4))).toBe(fromInt(-12));
  });
  it("divides", () => {
    expect(fdiv(fromInt(12), fromInt(4))).toBe(fromInt(3));
    expect(fdiv(ONE, fromInt(2))).toBe(ONE / 2);
    expect(fdiv(fromInt(-9), fromInt(3))).toBe(fromInt(-3));
  });
  it("integer sqrt is exact floor", () => {
    for (const n of [0, 1, 2, 3, 4, 15, 16, 17, 99999, 2 ** 31 - 1, 2 ** 40]) {
      const r = isqrt(n);
      expect(r * r).toBeLessThanOrEqual(n);
      expect((r + 1) * (r + 1)).toBeGreaterThan(n);
    }
  });
  it("fsqrt of perfect squares", () => {
    expect(fsqrt(fromInt(9))).toBe(fromInt(3));
    expect(fsqrt(fromInt(2))).toBe(92681); // floor(sqrt(2) * 65536)
  });
  it("lerps", () => {
    expect(flerp(fromInt(0), fromInt(10), ONE / 2)).toBe(fromInt(5));
  });
  it("squared distance", () => {
    expect(fdist2(0, 0, fromInt(3), fromInt(4))).toBe(fromInt(25));
  });
  it("is pure (repeatable)", () => {
    const a = fmul(123456, 789012),
      b = fmul(123456, 789012);
    expect(a).toBe(b);
  });
});
