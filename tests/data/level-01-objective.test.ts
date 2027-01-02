import { describe, expect, it } from "vitest";
import { LevelDefSchema } from "../../src/data/schema";
import levelData from "../../src/data/levels/level-01.json";
import { findFranchiseTerms } from "./franchiseTerms";

const { objective } = LevelDefSchema.parse(levelData);

describe("level-01 objective text", () => {
  it("carries the lines the HUD shows", () => {
    expect(objective).toEqual({
      win: "Destroy all enemy structures",
      warnLast: "Keep one structure standing",
      countSeen: "{count} known standing",
      noneSpotted: "none spotted yet",
      noneStanding: "none known standing",
    });
  });

  it("contains no franchise terms", () => {
    expect(findFranchiseTerms(Object.values(objective))).toEqual([]);
  });
});
