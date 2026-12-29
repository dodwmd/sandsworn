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

  it("forgets the unit as soon as a snapshot lacks it, so a reused id is not mistaken for it", () => {
    const tracker = createLastBuilt();
    tracker.observe([5]);
    tracker.observe([5, 9]);
    tracker.observe([5]);
    expect(tracker.latest()).toBeUndefined();
  });

  it("counts a unit that takes a freed id as newly built", () => {
    const tracker = createLastBuilt();
    tracker.observe([5, 9]);
    tracker.observe([5]);
    tracker.observe([5, 9]);
    expect(tracker.latest()).toBe(9);
  });

  it("falls back to nothing when the newer of two is lost, even if an older one remains", () => {
    const tracker = createLastBuilt();
    tracker.observe([1]);
    tracker.observe([1, 7]);
    tracker.observe([1, 7, 3]);
    tracker.observe([1, 7]);
    expect(tracker.latest()).toBeUndefined();
  });
});
