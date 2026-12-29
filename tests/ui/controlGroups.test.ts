import { describe, expect, it } from "vitest";
import { createControlGroups } from "../../src/ui/controlGroups";

describe("control groups", () => {
  it("recalls what was assigned to a slot", () => {
    const groups = createControlGroups();
    groups.assign(1, [4, 2]);
    expect(groups.recall(1)).toEqual([2, 4]);
  });

  it("keeps slots apart and recalls nothing from an empty slot", () => {
    const groups = createControlGroups();
    groups.assign(1, [2]);
    groups.assign(2, [9]);
    expect(groups.recall(2)).toEqual([9]);
    expect(groups.recall(3)).toEqual([]);
  });

  it("replaces a slot and clears it when assigned an empty selection", () => {
    const groups = createControlGroups();
    groups.assign(1, [2]);
    groups.assign(1, [5]);
    expect(groups.recall(1)).toEqual([5]);
    groups.assign(1, []);
    expect(groups.recall(1)).toEqual([]);
  });

  it("is not changed by later edits to the assigned array", () => {
    const groups = createControlGroups();
    const ids = [1, 2];
    groups.assign(1, ids);
    ids.push(3);
    expect(groups.recall(1)).toEqual([1, 2]);
  });

  it("ignores slots outside 1 to 9", () => {
    const groups = createControlGroups();
    groups.assign(0, [1]);
    groups.assign(10, [1]);
    expect(groups.recall(0)).toEqual([]);
    expect(groups.recall(10)).toEqual([]);
  });
});
