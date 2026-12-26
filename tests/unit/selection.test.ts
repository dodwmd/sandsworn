import { describe, expect, it } from "vitest";
import { applySelection, toggleSelection } from "../../src/ui/selection";

describe("applySelection", () => {
  it("replaces the selection in replace mode", () => {
    expect(applySelection([1, 2], [4, 3], "replace")).toEqual([3, 4]);
  });

  it("adds to the selection when additive, without duplicates", () => {
    expect(applySelection([1, 3], [3, 2], "add")).toEqual([1, 2, 3]);
  });

  it("clears the selection when nothing was picked in replace mode", () => {
    expect(applySelection([1, 2], [], "replace")).toEqual([]);
  });

  it("keeps the selection when nothing was picked in add mode", () => {
    expect(applySelection([1, 2], [], "add")).toEqual([1, 2]);
  });
});

describe("toggleSelection", () => {
  it("removes a selected id and adds an unselected one", () => {
    expect(toggleSelection([1, 2, 3], 2)).toEqual([1, 3]);
    expect(toggleSelection([1, 3], 2)).toEqual([1, 2, 3]);
  });

  it("returns sorted ids even for unsorted input", () => {
    expect(toggleSelection([3, 1], 2)).toEqual([1, 2, 3]);
    expect(toggleSelection([3, 2, 1], 2)).toEqual([1, 3]);
  });
});
