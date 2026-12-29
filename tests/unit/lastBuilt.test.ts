import { describe, expect, it } from "vitest";
import { createLastBuilt } from "../../src/game/lastBuilt";

describe("last built unit", () => {
  it("knows nothing before a unit is produced", () => {
    const tracker = createLastBuilt();
    tracker.observe([1, 2, 3]);
    expect(tracker.latest()).toBeUndefined();
  });

  it("does not count units that were already there on the first look", () => {
    const tracker = createLastBuilt();
    tracker.observe([5, 6]);
    tracker.observe([5, 6]);
    expect(tracker.latest()).toBeUndefined();
  });

  it("remembers the newest unit that appeared afterwards", () => {
    const tracker = createLastBuilt();
    tracker.observe([5]);
    tracker.observe([5, 9]);
    expect(tracker.latest()).toBe(9);
    tracker.observe([5, 9, 12]);
    expect(tracker.latest()).toBe(12);
  });

  it("takes the highest id when two appear together", () => {
    const tracker = createLastBuilt();
    tracker.observe([5]);
    tracker.observe([5, 8, 7]);
    expect(tracker.latest()).toBe(8);
  });

  it("keeps the last answer when the unit is gone, so lookup can decide", () => {
    const tracker = createLastBuilt();
    tracker.observe([5]);
    tracker.observe([5, 9]);
    tracker.observe([5]);
    expect(tracker.latest()).toBe(9);
  });
});
