import { describe, expect, it } from "vitest";
import { meshKindOf } from "../../src/game/meshKind";
import { EntityKind } from "../../src/sim/defs";

describe("meshKindOf", () => {
  it("draws units as infantry and structures as a yard", () => {
    expect(meshKindOf(EntityKind.unit)).toBe("infantry");
    expect(meshKindOf(EntityKind.structure)).toBe("yard");
  });

  it("rejects a wire kind it cannot draw", () => {
    expect(() => meshKindOf(0)).toThrow(/entity kind 0/);
    expect(() => meshKindOf(9)).toThrow(/entity kind 9/);
  });
});
