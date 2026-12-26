import { describe, expect, it } from "vitest";
import {
  StoryBeatKindSchema,
  StructureFunctionSchema,
  UnitClassSchema,
  WeaponTargetSchema,
} from "../../src/data/schema";

describe("enums", () => {
  it("expose exactly the documented values", () => {
    expect(StructureFunctionSchema.options).toEqual([
      "yard",
      "power",
      "refinery",
      "barracks",
      "factory",
      "airpad",
      "turret",
      "special",
    ]);
    expect(UnitClassSchema.options).toEqual(["infantry", "vehicle", "harvester", "air", "worm"]);
    expect(StoryBeatKindSchema.options).toEqual(["briefing", "debrief-win", "debrief-lose"]);
    expect(WeaponTargetSchema.options).toEqual(["ground", "air", "structure"]);
  });
});
