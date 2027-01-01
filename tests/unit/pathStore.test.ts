import { describe, expect, it } from "vitest";
import { PathStore } from "../../src/sim/pathStore";

describe("PathStore", () => {
  it("walks an assigned path tile by tile until exhausted", () => {
    const store = new PathStore(4, 10);
    store.assign(2, [
      { x: 1, y: 0 },
      { x: 2, y: 1 },
    ]);
    expect(store.has(2)).toBe(true);
    expect(store.exhausted(2)).toBe(false);
    expect(store.next(2)).toEqual({ x: 1, y: 0 });
    store.advance(2);
    expect(store.next(2)).toEqual({ x: 2, y: 1 });
    store.advance(2);
    expect(store.exhausted(2)).toBe(true);
  });

  it("refuses to name a next tile for an entity without a path", () => {
    const store = new PathStore(4, 10);
    expect(() => store.next(1)).toThrow(/no path/);
    store.assign(1, [{ x: 5, y: 5 }]);
    store.clear(1);
    expect(() => store.next(1)).toThrow(/no path/);
  });

  it("refuses to name a next tile once the path is exhausted", () => {
    const store = new PathStore(4, 10);
    store.assign(1, [{ x: 5, y: 5 }]);
    store.advance(1);
    expect(() => store.next(1)).toThrow(/exhausted/);
  });

  it("keeps paths of different entities apart", () => {
    const store = new PathStore(4, 10);
    store.assign(0, [{ x: 3, y: 3 }]);
    store.assign(1, [{ x: 4, y: 4 }]);
    store.advance(0);
    expect(store.next(1)).toEqual({ x: 4, y: 4 });
  });

  it("forgets a cleared path and treats unknown entities as exhausted", () => {
    const store = new PathStore(4, 10);
    store.assign(1, [{ x: 5, y: 5 }]);
    store.clear(1);
    expect(store.has(1)).toBe(false);
    expect(store.exhausted(1)).toBe(true);
  });

  it("restarts from the first tile when a path is reassigned", () => {
    const store = new PathStore(4, 10);
    store.assign(1, [{ x: 5, y: 5 }]);
    store.advance(1);
    store.assign(1, [{ x: 6, y: 6 }]);
    expect(store.next(1)).toEqual({ x: 6, y: 6 });
  });

  it("remembers which tiles a route crosses an idle friend on, until the path is cleared", () => {
    const store = new PathStore(4, 10);
    const steps = [
      { x: 1, y: 0 },
      { x: 2, y: 0 },
    ];
    store.assign(1, steps, [steps[1]]);
    expect(store.isPlannedThroughFriend(1, steps[0])).toBe(false);
    expect(store.isPlannedThroughFriend(1, steps[1])).toBe(true);
    store.clear(1);
    expect(store.isPlannedThroughFriend(1, steps[1])).toBe(false);
  });

  it("has no friend tiles for an entity that never had a path", () => {
    expect(new PathStore(4, 10).friendTilesOf(3)).toEqual([]);
  });
});
