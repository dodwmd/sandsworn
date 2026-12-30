import { describe, expect, it } from "vitest";
import { rayBoxDistance } from "../../src/render/boxRay";

const box = { min: { x: 2, y: 0, z: 4 }, max: { x: 5, y: 3, z: 6 } };

describe("rayBoxDistance", () => {
  it("hits the roof of the box from above", () => {
    const distance = rayBoxDistance({ x: 3, y: 10, z: 5 }, { x: 0, y: -1, z: 0 }, box);
    expect(distance).toBeCloseTo(7);
  });

  it("hits a side face on an oblique ray", () => {
    const distance = rayBoxDistance({ x: 3, y: 6, z: 9 }, { x: 0, y: -1, z: -1 }, box);
    expect(distance).toBeCloseTo(3);
  });

  it("misses when the ray passes beside the box", () => {
    expect(rayBoxDistance({ x: 9, y: 10, z: 5 }, { x: 0, y: -1, z: 0 }, box)).toBeUndefined();
  });

  it("misses a box behind the ray", () => {
    expect(rayBoxDistance({ x: 3, y: 10, z: 5 }, { x: 0, y: 1, z: 0 }, box)).toBeUndefined();
  });

  it("handles a ray parallel to an axis inside and outside the slab", () => {
    expect(rayBoxDistance({ x: 3, y: 1, z: 0 }, { x: 0, y: 0, z: 1 }, box)).toBeCloseTo(4);
    expect(rayBoxDistance({ x: 9, y: 1, z: 0 }, { x: 0, y: 0, z: 1 }, box)).toBeUndefined();
  });

  it("counts a ray that starts exactly on a face and runs parallel to it as inside", () => {
    expect(rayBoxDistance({ x: 2, y: 10, z: 5 }, { x: 0, y: -1, z: 0 }, box)).toBeCloseTo(7);
  });

  it("counts a ray that only touches an edge", () => {
    expect(rayBoxDistance({ x: 8, y: 9, z: 5 }, { x: -1, y: -1, z: 0 }, box)).toBeCloseTo(6);
  });
});
