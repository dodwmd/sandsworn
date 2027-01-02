import { describe, expect, it } from "vitest";
import { stillThere } from "../../src/ui/unitChangeSet";

describe("stillThere", () => {
  it("keeps ids that are alive and did not die", () => {
    expect(stillThere([1, 2, 3], [1, 2, 3], [])).toEqual([1, 2, 3]);
  });

  it("drops ids that are no longer alive", () => {
    expect(stillThere([1, 2, 3], [1, 3], [])).toEqual([1, 3]);
  });

  it("drops ids that died even when the id is alive again", () => {
    expect(stillThere([1, 2, 3], [1, 2, 3], [2])).toEqual([1, 3]);
  });
});
