import { describe, expect, it } from "vitest";
import { stillThere } from "../../src/ui/unitChanges";

describe("stillThere", () => {
  it("keeps ids that are present and did not die", () => {
    expect(stillThere([1, 2, 3], { present: [1, 2, 3], structures: [], died: [] })).toEqual([
      1, 2, 3,
    ]);
  });

  it("drops ids that are no longer present", () => {
    expect(stillThere([1, 2, 3], { present: [1, 3], structures: [], died: [] })).toEqual([1, 3]);
  });

  it("drops ids that died even when the id is present again", () => {
    expect(stillThere([1, 2, 3], { present: [1, 2, 3], structures: [], died: [2] })).toEqual([
      1, 3,
    ]);
  });

  it("keeps a selected own structure that is still there", () => {
    expect(stillThere([40], { present: [1], structures: [40], died: [] })).toEqual([40]);
  });

  it("drops a structure that was sold or destroyed even when its id is an own structure again", () => {
    expect(stillThere([40], { present: [], structures: [40], died: [40] })).toEqual([]);
  });

  it("drops a structure whose id is gone", () => {
    expect(stillThere([40], { present: [1], structures: [41], died: [] })).toEqual([]);
  });
});
