import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { createProducerLookup } from "../../src/game/structureLookup";
import { defIndexOf } from "./support/defIndex";

const data = loadGameData(rawGameContent);
const producesUnits = createProducerLookup(data);

describe("producer lookup", () => {
  it("is true for structures that train units", () => {
    expect(producesUnits(defIndexOf(data, "barracks"))).toBe(true);
    expect(producesUnits(defIndexOf(data, "factory"))).toBe(true);
  });

  it("is false for structures that train nothing", () => {
    expect(producesUnits(defIndexOf(data, "yard"))).toBe(false);
    expect(producesUnits(defIndexOf(data, "power"))).toBe(false);
    expect(producesUnits(defIndexOf(data, "refinery"))).toBe(false);
  });

  it("is false for units and unknown indexes", () => {
    expect(producesUnits(defIndexOf(data, "infantry"))).toBe(false);
    expect(producesUnits(100000)).toBe(false);
  });
});
