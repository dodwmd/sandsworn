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

  it("replaces a slot but keeps it when assigned an empty selection", () => {
    const groups = createControlGroups();
    groups.assign(1, [2]);
    groups.assign(1, [5]);
    expect(groups.recall(1)).toEqual([5]);
    groups.assign(1, []);
    expect(groups.recall(1)).toEqual([5]);
  });

  it("forgets members that are no longer present, in every slot", () => {
    const groups = createControlGroups();
    groups.assign(1, [2, 3]);
    groups.assign(2, [3, 4]);
    groups.prune({ present: [2, 4], structures: [], died: [] });
    expect(groups.recall(1)).toEqual([2]);
    expect(groups.recall(2)).toEqual([4]);
  });

  it("forgets members that died even when their id is present again", () => {
    const groups = createControlGroups();
    groups.assign(1, [2, 3]);
    groups.prune({ present: [2, 3], structures: [], died: [3] });
    expect(groups.recall(1)).toEqual([2]);
  });

  it("forgets a grouped unit whose id comes back as an own structure", () => {
    const groups = createControlGroups();
    groups.assign(1, [2, 3]);
    groups.prune({ present: [2], structures: [3], died: [] });
    expect(groups.recall(1)).toEqual([2]);
  });

  it("is not changed by later edits to the assigned array", () => {
    const groups = createControlGroups();
    const ids = [1, 2];
    groups.assign(1, ids);
    ids.push(3);
    expect(groups.recall(1)).toEqual([1, 2]);
  });

  it("keeps the first and the last slot", () => {
    const groups = createControlGroups();
    groups.assign(1, [3]);
    groups.assign(9, [4]);
    expect(groups.recall(1)).toEqual([3]);
    expect(groups.recall(9)).toEqual([4]);
  });

  it("ignores slots outside 1 to 9", () => {
    const groups = createControlGroups();
    groups.assign(0, [1]);
    groups.assign(10, [1]);
    expect(groups.recall(0)).toEqual([]);
    expect(groups.recall(10)).toEqual([]);
  });
});
