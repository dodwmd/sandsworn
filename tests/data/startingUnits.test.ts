import { describe, expect, it } from "vitest";
import type { FactionDef } from "../../src/data/schema";
import { describeUnfielded } from "../../src/data/startingUnits";

const house = { id: "ember" } as FactionDef;

describe("describeUnfielded", () => {
  it("names the faction and the role", () => {
    expect(describeUnfielded(house, { role: "trooper", count: 1 })).toBe(
      "faction 'ember' cannot field starting role 'trooper'",
    );
  });

  it("names the faction and the unit id", () => {
    expect(describeUnfielded(house, { unit: "infantry", count: 1 })).toBe(
      "faction 'ember' cannot field starting unit 'infantry'",
    );
  });
});
