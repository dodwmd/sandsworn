import { describe, expect, it } from "vitest";
import { placementReasonText } from "../../src/game/placementReason";

describe("placementReasonText", () => {
  it.each([
    ["noSlab", "Needs concrete"],
    ["blockedByUnit", "Blocked by a unit"],
    ["blockedByStructure", "Blocked by a structure"],
    ["outOfBounds", "Off the edge of the map"],
    ["sealsRefinery", "Leave the refinery a way out for harvesters"],
    ["notEnoughSupplies", "Not enough glint"],
    ["notAdjacent", "Slabs must touch existing concrete"],
    ["notSeen", "Slabs need ground you can see"],
  ])("says %s as %s", (reason, text) => {
    expect(placementReasonText(reason)).toBe(text);
  });

  it("falls back to a plain refusal for a reason it does not know", () => {
    expect(placementReasonText("somethingNew")).toBe("Cannot build here");
    expect(placementReasonText("toString")).toBe("Cannot build here");
  });
});
