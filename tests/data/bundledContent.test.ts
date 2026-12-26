import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";

describe("bundled game content", () => {
  it("passes validation and holds level-01 and both houses", () => {
    const data = loadGameData(rawGameContent);
    expect([...data.levels.keys()]).toEqual(["level-01"]);
    expect([...data.factions.keys()].sort((a, b) => a.localeCompare(b))).toEqual([
      "meridian",
      "tessarine",
    ]);
  });
});
