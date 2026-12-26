import { describe, expect, it } from "vitest";
import { SpatialHash } from "../../src/sim/spatial";
import { fromInt } from "../../src/sim/fixed";

describe("SpatialHash", () => {
  it("finds entities within radius, sorted by id", () => {
    const h = new SpatialHash(32, 32, 4);
    h.clear();
    h.insert(5, fromInt(10), fromInt(10));
    h.insert(2, fromInt(11), fromInt(10));
    h.insert(9, fromInt(30), fromInt(30));
    expect(h.query(fromInt(10), fromInt(10), fromInt(3))).toEqual([2, 5]);
  });
  it("excludes entities just outside radius", () => {
    const h = new SpatialHash(32, 32, 4);
    h.insert(1, fromInt(0), fromInt(0));
    expect(h.query(fromInt(5), fromInt(0), fromInt(4))).toEqual([]);
    expect(h.query(fromInt(4), fromInt(0), fromInt(4))).toEqual([1]);
  });
  it("handles edges and clear", () => {
    const h = new SpatialHash(8, 8, 4);
    h.insert(1, fromInt(7), fromInt(7));
    expect(h.query(fromInt(7), fromInt(7), fromInt(20))).toEqual([1]);
    h.clear();
    expect(h.query(fromInt(7), fromInt(7), fromInt(20))).toEqual([]);
  });
  it("ignores inserts and finds nothing in a world with no cells", () => {
    const h = new SpatialHash(0, 0, 4);
    h.insert(1, fromInt(0), fromInt(0));
    expect(h.query(fromInt(0), fromInt(0), fromInt(10))).toEqual([]);
  });
});
