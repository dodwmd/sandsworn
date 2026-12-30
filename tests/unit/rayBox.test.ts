import { describe, expect, it } from "vitest";
import { rayBoxDistance } from "../../src/render/rayBox";

const BOX = { min: { x: 2, y: 0, z: 4 }, max: { x: 4, y: 1, z: 6 } };

describe("rayBoxDistance", () => {
  it("reads the ray parameter where a sloped ray enters a box", () => {
    const at = rayBoxDistance({ x: 3, y: 5, z: 0 }, { x: 0, y: -1, z: 1 }, BOX);
    expect(at).toBeCloseTo(4, 5);
  });

  it("hits the roof of a box from above", () => {
    expect(rayBoxDistance({ x: 3, y: 5, z: 5 }, { x: 0, y: -1, z: 0 }, BOX)).toBeCloseTo(4, 5);
  });

  it("misses a box the ray passes beside", () => {
    expect(rayBoxDistance({ x: 8, y: 5, z: 5 }, { x: 0, y: -1, z: 0 }, BOX)).toBeUndefined();
  });

  it("misses a box behind the origin", () => {
    expect(rayBoxDistance({ x: 3, y: 5, z: 5 }, { x: 0, y: 1, z: 0 }, BOX)).toBeUndefined();
  });

  it("starts at zero when the origin is inside the box", () => {
    expect(rayBoxDistance({ x: 3, y: 0.5, z: 5 }, { x: 0, y: 1, z: 0 }, BOX)).toBe(0);
  });

  it("misses when the ray runs parallel to a slab and outside it", () => {
    expect(rayBoxDistance({ x: 3, y: 2, z: 0 }, { x: 0, y: 0, z: 1 }, BOX)).toBeUndefined();
  });

  it("hits when the ray runs parallel to a slab and inside it", () => {
    expect(rayBoxDistance({ x: 3, y: 0.5, z: 0 }, { x: 0, y: 0, z: 1 }, BOX)).toBeCloseTo(4, 5);
  });
});
