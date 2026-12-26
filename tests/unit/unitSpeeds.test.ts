import { describe, expect, it } from "vitest";
import units from "../../src/data/units.json";
import { ONE } from "../../src/sim/fixed";
import { unitSpeedTable } from "../../src/sim/unitSpeeds";

describe("unitSpeedTable", () => {
  it("converts thousandths of a tile per tick to 16.16 fixed point by definition order", () => {
    const table = unitSpeedTable(
      new Map([
        ["slow", { speed: 60 }],
        ["fast", { speed: 1000 }],
      ]),
    );
    expect([...table]).toEqual([Math.floor((60 * ONE) / 1000), ONE]);
  });

  it("rounds a fractional fixed-point speed down", () => {
    const table = unitSpeedTable(new Map([["odd", { speed: 70 }]]));
    expect([...table]).toEqual([4587]);
  });

  it("gives every shipped unit a non-negative speed and every mobile one a positive speed", () => {
    const table = unitSpeedTable(new Map(units.map((def) => [def.id, def])));
    expect(table).toHaveLength(units.length);
    expect([...table].every((speed) => speed >= 0)).toBe(true);
    const mobile = units.flatMap((def, index) => (def.class === "worm" ? [] : [table[index]]));
    expect(mobile.every((speed) => speed > 0)).toBe(true);
  });
});
