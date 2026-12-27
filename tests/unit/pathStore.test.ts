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

  it("puts a step in front of the rest of the path", () => {
    const store = new PathStore(4, 10);
    store.assign(1, [
      { x: 1, y: 0 },
      { x: 2, y: 0 },
      { x: 3, y: 0 },
    ]);
    store.advance(1);
    store.prepend(1, { x: 0, y: 0 });
    expect(store.next(1)).toEqual({ x: 0, y: 0 });
    store.advance(1);
    expect(store.next(1)).toEqual({ x: 2, y: 0 });
    store.advance(1);
    expect(store.next(1)).toEqual({ x: 3, y: 0 });
    store.advance(1);
    expect(store.exhausted(1)).toBe(true);
  });

  it("refuses to put a step in front of an entity without a path", () => {
    const store = new PathStore(4, 10);
    expect(() => {
      store.prepend(1, { x: 0, y: 0 });
    }).toThrow(/no path/);
  });
});
