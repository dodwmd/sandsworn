import { describe, expect, it } from "vitest";
import { applySelection, toggleSelection } from "../../src/ui/selection";

describe("applySelection", () => {
  it("replaces the selection by default", () => {
    expect(applySelection([1, 2], [4, 3], false)).toEqual([3, 4]);
  });

  it("adds to the selection when additive, without duplicates", () => {
    expect(applySelection([1, 3], [3, 2], true)).toEqual([1, 2, 3]);
  });

  it("clears the selection when nothing was picked and not additive", () => {
    expect(applySelection([1, 2], [], false)).toEqual([]);
    expect(applySelection([1, 2], [], true)).toEqual([1, 2]);
  });
});

describe("toggleSelection", () => {
  it("removes a selected id and adds an unselected one", () => {
    expect(toggleSelection([1, 2, 3], 2)).toEqual([1, 3]);
    expect(toggleSelection([1, 3], 2)).toEqual([1, 2, 3]);
  });
});
