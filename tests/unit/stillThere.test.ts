import { describe, expect, it } from "vitest";
import { stillThere } from "../../src/ui/unitChanges";

describe("stillThere", () => {
  it("keeps ids that are present and did not die", () => {
    expect(stillThere([1, 2, 3], { present: [1, 2, 3], died: [] })).toEqual([1, 2, 3]);
  });

  it("drops ids that are no longer present", () => {
    expect(stillThere([1, 2, 3], { present: [1, 3], died: [] })).toEqual([1, 3]);
  });

  it("drops ids that died even when the id is present again", () => {
    expect(stillThere([1, 2, 3], { present: [1, 2, 3], died: [2] })).toEqual([1, 3]);
  });
});
