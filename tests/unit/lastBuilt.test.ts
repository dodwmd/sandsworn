import { describe, expect, it } from "vitest";
import { createLastBuilt } from "../../src/game/lastBuilt";

const seen = (
  ...present: number[]
): {
  present: number[];
  structures: number[];
  died: number[];
} => ({
  present,
  structures: [],
  died: [],
});

describe("last built unit", () => {
  it("knows nothing before a unit is produced", () => {
    const tracker = createLastBuilt();
    tracker.observe(seen(1, 2, 3));
    expect(tracker.latest()).toBeUndefined();
  });

  it("does not count units that were already there on the first look", () => {
    const tracker = createLastBuilt();
    tracker.observe(seen(5, 6));
    tracker.observe(seen(5, 6));
    expect(tracker.latest()).toBeUndefined();
  });

  it("remembers the newest unit that appeared afterwards", () => {
    const tracker = createLastBuilt();
    tracker.observe(seen(5));
    tracker.observe(seen(5, 9));
    expect(tracker.latest()).toBe(9);
    tracker.observe(seen(5, 9, 12));
    expect(tracker.latest()).toBe(12);
  });

  it("takes the highest id when two appear together", () => {
    const tracker = createLastBuilt();
    tracker.observe(seen(5));
    tracker.observe(seen(5, 8, 7));
    expect(tracker.latest()).toBe(8);
  });

  it("takes the highest id whatever order the ids arrive in", () => {
    for (const order of [
      [7, 8],
      [8, 7],
      [6, 9, 7],
    ]) {
      const tracker = createLastBuilt();
      tracker.observe(seen(5));
      tracker.observe(seen(5, ...order));
      expect(tracker.latest()).toBe(Math.max(...order));
    }
  });

  it("forgets the unit as soon as a snapshot lacks it", () => {
    const tracker = createLastBuilt();
    tracker.observe(seen(5));
    tracker.observe(seen(5, 9));
    tracker.observe(seen(5));
    expect(tracker.latest()).toBeUndefined();
  });

  it("counts a unit that takes a freed id as newly built", () => {
    const tracker = createLastBuilt();
    tracker.observe(seen(5, 9));
    tracker.observe(seen(5));
    tracker.observe(seen(5, 9));
    expect(tracker.latest()).toBe(9);
  });

  it("forgets the newest when a later snapshot lacks it, even if an older one remains", () => {
    const tracker = createLastBuilt();
    tracker.observe(seen(1));
    tracker.observe(seen(1, 7));
    tracker.observe(seen(1, 7, 3));
    tracker.observe(seen(1, 7));
    expect(tracker.latest()).toBeUndefined();
  });

  it("treats an id that died and was reused in the same snapshot as a new unit", () => {
    const tracker = createLastBuilt();
    tracker.observe(seen(5));
    tracker.observe(seen(5, 9));
    tracker.observe({ present: [5, 9, 3], structures: [], died: [9] });
    expect(tracker.latest()).toBe(9);
    tracker.observe(seen(5, 9, 3));
    tracker.observe({ present: [5, 9, 3], structures: [], died: [3] });
    expect(tracker.latest()).toBe(3);
  });

  it("forgets a newest unit that died without its id coming back", () => {
    const tracker = createLastBuilt();
    tracker.observe(seen(5));
    tracker.observe(seen(5, 9));
    tracker.observe({ present: [5], structures: [], died: [9] });
    expect(tracker.latest()).toBeUndefined();
  });
});
