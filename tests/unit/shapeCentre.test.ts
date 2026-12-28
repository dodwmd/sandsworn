import { describe, expect, it } from "vitest";
import { entityShape, shapeCentre } from "../../src/render/entityShape";

describe("shapeCentre", () => {
  it("is the position itself for a shape without a footprint", () => {
    expect(shapeCentre(entityShape("infantry"), 3.25, 7.5)).toEqual({ x: 3.25, y: 7.5 });
  });

  it("offsets by half the footprint width on x and half its height on y", () => {
    const shape = entityShape("yard", { w: 3, h: 5 });
    expect(shapeCentre(shape, 10, 20)).toEqual({ x: 11.5, y: 22.5 });
  });
});
