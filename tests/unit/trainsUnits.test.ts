import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import type { StructureDef } from "../../src/data/schema";
import { trainsUnits } from "../../src/sim/trainsUnits";

const data = loadGameData(rawGameContent);

function structureOf(id: string): StructureDef {
  const found = data.structures.get(id);
  if (!found) throw new Error(id);
  return found;
}

describe("trainsUnits", () => {
  it("is true for a structure that produces units", () => {
    expect(trainsUnits(structureOf("barracks"))).toBe(true);
  });

  it("is false for a structure that produces nothing", () => {
    expect(trainsUnits(structureOf("power"))).toBe(false);
  });
});
