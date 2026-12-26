import { describe, expect, it } from "vitest";
import { EXPLORED_ALPHA, HIDDEN_ALPHA, VISIBLE_ALPHA, fogOverlay } from "../../src/render/fog";
import { EXPLORED, HIDDEN, VISIBLE } from "../../src/shared/fogState";

const WIDTH = 3;
const HEIGHT = 2;
const states = (): Uint8Array =>
  Uint8Array.from([HIDDEN, EXPLORED, VISIBLE, VISIBLE, HIDDEN, EXPLORED]);

const pixel = (buffer: Uint8ClampedArray, x: number, y: number): number[] => {
  const at = (y * WIDTH + x) * 4;
  return Array.from(buffer.subarray(at, at + 4));
};

describe("fog overlay alphas", () => {
  it("has distinct alphas ordered hidden, explored, visible", () => {
    expect(HIDDEN_ALPHA).toBe(255);
    expect(VISIBLE_ALPHA).toBe(0);
    expect(EXPLORED_ALPHA).toBeGreaterThan(VISIBLE_ALPHA);
    expect(EXPLORED_ALPHA).toBeLessThan(HIDDEN_ALPHA);
  });

  it("matches the sim state codes", () => {
    expect([HIDDEN, EXPLORED, VISIBLE]).toEqual([0, 1, 2]);
  });
});

describe("fogOverlay", () => {
  it("returns width * height * 4 bytes on a non-square map", () => {
    expect(fogOverlay(states(), WIDTH, HEIGHT)).toHaveLength(WIDTH * HEIGHT * 4);
  });

  it("writes black with the state alpha for each state", () => {
    const buffer = fogOverlay(states(), WIDTH, HEIGHT);
    expect(pixel(buffer, 0, 0)).toEqual([0, 0, 0, HIDDEN_ALPHA]);
    expect(pixel(buffer, 1, 0)).toEqual([0, 0, 0, EXPLORED_ALPHA]);
    expect(pixel(buffer, 2, 0)).toEqual([0, 0, 0, VISIBLE_ALPHA]);
  });

  it("indexes row-major with width as the stride", () => {
    const buffer = fogOverlay(states(), WIDTH, HEIGHT);
    expect(pixel(buffer, 0, 1)).toEqual([0, 0, 0, VISIBLE_ALPHA]);
    expect(pixel(buffer, 1, 1)).toEqual([0, 0, 0, HIDDEN_ALPHA]);
    expect(pixel(buffer, 2, 1)).toEqual([0, 0, 0, EXPLORED_ALPHA]);
  });

  it("is deterministic", () => {
    expect(fogOverlay(states(), WIDTH, HEIGHT)).toEqual(fogOverlay(states(), WIDTH, HEIGHT));
  });

  it("rejects a negative state code instead of wrapping to the last entry", () => {
    const bad = new Int8Array(states());
    bad[4] = -1;
    expect(() => fogOverlay(bad as unknown as Uint8Array, WIDTH, HEIGHT)).toThrow(RangeError);
  });

  it.each([3, 255])("rejects unknown state code %i", (code) => {
    const bad = states();
    bad[4] = code;
    expect(() => fogOverlay(bad, WIDTH, HEIGHT)).toThrow(RangeError);
  });

  it("rejects a fractional width or height", () => {
    expect(() => fogOverlay(new Uint8Array(3), 1.5, 2)).toThrow(RangeError);
    expect(() => fogOverlay(new Uint8Array(3), 2, 1.5)).toThrow(RangeError);
  });

  it("rejects a negative width or height", () => {
    expect(() => fogOverlay(new Uint8Array(3), -1, -3)).toThrow(RangeError);
    expect(() => fogOverlay(new Uint8Array(0), -2, 0)).toThrow(RangeError);
    expect(() => fogOverlay(new Uint8Array(0), 0, -2)).toThrow(RangeError);
  });

  it("rejects NaN and infinite dimensions", () => {
    expect(() => fogOverlay(new Uint8Array(0), Number.NaN, 0)).toThrow(RangeError);
    expect(() => fogOverlay(new Uint8Array(0), 0, Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });

  it("accepts an empty map", () => {
    expect(fogOverlay(new Uint8Array(0), 0, 5)).toHaveLength(0);
  });

  it("rejects a state array that does not match the dimensions", () => {
    expect(() => fogOverlay(states(), HEIGHT, HEIGHT)).toThrow(RangeError);
  });
});

describe("fogOverlay output reuse", () => {
  it("fills and returns the supplied buffer", () => {
    const out = new Uint8ClampedArray(WIDTH * HEIGHT * 4).fill(77);
    const result = fogOverlay(states(), WIDTH, HEIGHT, out);
    expect(result).toBe(out);
    expect(pixel(out, 2, 0)).toEqual([0, 0, 0, VISIBLE_ALPHA]);
    expect(pixel(out, 0, 0)).toEqual([0, 0, 0, HIDDEN_ALPHA]);
  });

  it("rejects an output buffer of the wrong size", () => {
    const out = new Uint8ClampedArray(WIDTH * WIDTH * 4);
    expect(() => fogOverlay(states(), WIDTH, HEIGHT, out)).toThrow(RangeError);
  });
});
