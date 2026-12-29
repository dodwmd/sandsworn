import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { createRefineryLookup } from "../../src/game/refineryLookup";
import { defIndexOf } from "./support/defIndex";

const data = loadGameData(rawGameContent);
const isRefinery = createRefineryLookup(data);

describe("refinery lookup", () => {
  it("is true for the refinery only", () => {
    expect(isRefinery(defIndexOf(data, "refinery"))).toBe(true);
    expect(isRefinery(defIndexOf(data, "yard"))).toBe(false);
  });

  it("is false for a unit def", () => {
    expect(isRefinery(defIndexOf(data, "harvester"))).toBe(false);
  });

  it("is false for indexes outside the table", () => {
    expect(isRefinery(-1)).toBe(false);
    expect(isRefinery(100000)).toBe(false);
  });
});
