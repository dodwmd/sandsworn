import { describe, expect, it } from "vitest";
import { cosDegrees, sinDegrees } from "../../src/sim/trig";

const ONE = 65_536;

describe("sinDegrees and cosDegrees", () => {
  it.each([
    [0, 0],
    [30, ONE / 2],
    [90, ONE],
    [150, ONE / 2],
    [180, 0],
    [210, -ONE / 2],
    [270, -ONE],
    [330, -ONE / 2],
  ])("sin of %s degrees is %s", (degrees, expected) => {
    expect(sinDegrees(degrees)).toBe(expected);
  });

  it.each([
    [0, ONE],
    [60, ONE / 2],
    [90, 0],
    [180, -ONE],
    [300, ONE / 2],
  ])("cos of %s degrees is %s", (degrees, expected) => {
    expect(cosDegrees(degrees)).toBe(expected);
  });

  it("matches the rounded sine of every whole degree", () => {
    for (let degrees = 0; degrees < 360; degrees++) {
      const expected = Math.round(Math.sin((degrees * Math.PI) / 180) * ONE);
      expect(sinDegrees(degrees), `sin ${String(degrees)}`).toBe(expected);
    }
  });

  it("wraps angles outside 0 to 359", () => {
    expect(sinDegrees(390)).toBe(ONE / 2);
    expect(sinDegrees(-30)).toBe(-ONE / 2);
    expect(cosDegrees(-90)).toBe(0);
  });
});
