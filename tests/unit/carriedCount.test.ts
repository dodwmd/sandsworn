import { describe, expect, it } from "vitest";
import { carriedCount } from "../../src/game/carriedCount";
import { snapshotOfRows } from "./support/snapshotFixtures";

describe("carriedCount", () => {
  const snapshot = snapshotOfRows(1, [
    { id: 1, x: 0, y: 0 },
    { id: 2, x: 0, y: 0 },
    { id: 3, x: 0, y: 0, carriedBy: 1 },
    { id: 4, x: 0, y: 0, carriedBy: 2 },
    { id: 5, x: 0, y: 0, carriedBy: 2 },
  ]);

  it("counts only the units carried by the asked lifter", () => {
    expect(carriedCount(snapshot, 1)).toBe(1);
    expect(carriedCount(snapshot, 2)).toBe(2);
  });

  it("is zero for a lifter carrying nothing", () => {
    expect(carriedCount(snapshot, 3)).toBe(0);
  });
});
