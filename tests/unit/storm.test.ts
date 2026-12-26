import { describe, expect, it } from "vitest";
import { fromInt } from "../../src/sim/fixed";
import {
  exposure,
  frontDistance,
  stormPhase,
  warningRemaining,
  type Shelter,
  type StormSchedule,
} from "../../src/sim/storm";

const schedule: StormSchedule = {
  startTick: 100,
  warningTicks: 20,
  durationTicks: 50,
  unitDirection: { x: fromInt(1), y: 0 },
  speed: fromInt(1),
  startOffset: 0,
  width: fromInt(4),
  damagePerTick: 3,
};

const FIXED_MAX = 0x7fffffff;

const open: Shelter = { isRock: () => false, isNearStructure: () => false };

describe("storm phases", () => {
  it("is idle before the warning window", () => {
    expect(stormPhase(schedule, 79)).toBe("idle");
  });
  it("warns for warningTicks before the start", () => {
    expect(stormPhase(schedule, 80)).toBe("warning");
    expect(stormPhase(schedule, 99)).toBe("warning");
  });
  it("is active for durationTicks then done", () => {
    expect(stormPhase(schedule, 100)).toBe("active");
    expect(stormPhase(schedule, 149)).toBe("active");
    expect(stormPhase(schedule, 150)).toBe("done");
  });
  it("counts the warning down in ticks", () => {
    expect(warningRemaining(schedule, 80)).toBe(20);
    expect(warningRemaining(schedule, 95)).toBe(5);
    expect(warningRemaining(schedule, 100)).toBe(0);
    expect(warningRemaining(schedule, 50)).toBe(20);
  });
});

describe("storm front", () => {
  it("advances one cell per tick along the direction", () => {
    expect(frontDistance(schedule, 100)).toBe(0);
    expect(frontDistance(schedule, 110)).toBe(fromInt(10));
  });
  it("scales with a fractional speed", () => {
    const slow = { ...schedule, speed: fromInt(1) / 2 };
    expect(frontDistance(slow, 110)).toBe(fromInt(5));
  });
  it("scales with a faster speed", () => {
    const fast = { ...schedule, speed: fromInt(3) };
    expect(frontDistance(fast, 110)).toBe(fromInt(30));
  });
  it("starts at the offset", () => {
    const offset = { ...schedule, startOffset: fromInt(-20) };
    expect(frontDistance(offset, 100)).toBe(fromInt(-20));
    expect(frontDistance(offset, 110)).toBe(fromInt(-10));
  });
  it("holds at the offset before the start tick", () => {
    const offset = { ...schedule, startOffset: fromInt(7) };
    expect(frontDistance(offset, 90)).toBe(fromInt(7));
    expect(frontDistance(offset, 0)).toBe(fromInt(7));
  });
  it("adds a positive offset to the travelled distance", () => {
    const offset = { ...schedule, startOffset: fromInt(10) };
    expect(frontDistance(offset, 105)).toBe(fromInt(15));
  });
  it("saturates instead of overflowing on long games", () => {
    const long = { ...schedule, startTick: 0, speed: fromInt(1) };
    expect(frontDistance(long, 1_000_000)).toBe(FIXED_MAX);
  });
  it("saturates with a positive start offset", () => {
    const offset = { ...schedule, startTick: 0, startOffset: fromInt(10) };
    expect(frontDistance(offset, 40_000)).toBe(FIXED_MAX);
  });
});

describe("storm exposure", () => {
  const tick = 110;
  it("damages open sand inside the band", () => {
    expect(exposure(schedule, tick, { x: 8, y: 0 }, open)).toBe(3);
    expect(exposure(schedule, tick, { x: 10, y: 5 }, open)).toBe(3);
  });
  it("spares cells outside the band", () => {
    expect(exposure(schedule, tick, { x: 5, y: 0 }, open)).toBe(0);
    expect(exposure(schedule, tick, { x: 12, y: 0 }, open)).toBe(0);
  });
  it("spares rock", () => {
    const rock: Shelter = { ...open, isRock: (x) => x === 8 };
    expect(exposure(schedule, tick, { x: 8, y: 0 }, rock)).toBe(0);
  });
  it("spares cells near a structure", () => {
    const near: Shelter = { ...open, isNearStructure: (_x, y) => y === 2 };
    expect(exposure(schedule, tick, { x: 8, y: 2 }, near)).toBe(0);
    expect(exposure(schedule, tick, { x: 8, y: 3 }, near)).toBe(3);
  });
  it("does no damage outside the active phase", () => {
    expect(exposure(schedule, 90, { x: 0, y: 0 }, open)).toBe(0);
    expect(exposure(schedule, 150, { x: 49, y: 0 }, open)).toBe(0);
  });
  it("follows a vertical direction", () => {
    const vertical: StormSchedule = { ...schedule, unitDirection: { x: 0, y: fromInt(1) } };
    expect(exposure(vertical, tick, { x: 0, y: 8 }, open)).toBe(3);
    expect(exposure(vertical, tick, { x: 8, y: 0 }, open)).toBe(0);
  });
  it("includes the band's leading edge and excludes its trailing edge", () => {
    const narrow = { ...schedule, width: fromInt(4) };
    expect(exposure(narrow, tick, { x: 10, y: 0 }, open)).toBe(3);
    expect(exposure(narrow, tick, { x: 11, y: 0 }, open)).toBe(0);
    expect(exposure(narrow, tick, { x: 7, y: 0 }, open)).toBe(3);
    expect(exposure(narrow, tick, { x: 6, y: 0 }, open)).toBe(0);
  });
  it("is exposed at exactly startTick and the last active tick", () => {
    expect(exposure(schedule, 100, { x: 0, y: 0 }, open)).toBe(3);
    expect(exposure(schedule, 149, { x: 49, y: 0 }, open)).toBe(3);
    expect(exposure(schedule, 99, { x: 0, y: 0 }, open)).toBe(0);
  });
  it("crosses a westward map from the east edge", () => {
    const west: StormSchedule = {
      ...schedule,
      unitDirection: { x: fromInt(-1), y: 0 },
      startOffset: fromInt(-64),
    };
    expect(exposure(west, 100, { x: 63, y: 0 }, open)).toBe(0);
    expect(exposure(west, 101, { x: 63, y: 0 }, open)).toBe(3);
    expect(exposure(west, 130, { x: 34, y: 9 }, open)).toBe(3);
    expect(exposure(west, 130, { x: 50, y: 9 }, open)).toBe(0);
    expect(exposure(west, 149, { x: 16, y: 0 }, open)).toBe(3);
  });
  it("crosses a cell at x>0 with a negative diagonal", () => {
    const half = 46341;
    const diagonal: StormSchedule = {
      ...schedule,
      unitDirection: { x: -half, y: -half },
      startOffset: fromInt(-90),
    };
    expect(exposure(diagonal, 134, { x: 40, y: 40 }, open)).toBe(3);
    expect(exposure(diagonal, 134, { x: 10, y: 10 }, open)).toBe(0);
    expect(exposure(diagonal, 149, { x: 10, y: 10 }, open)).toBe(0);
  });
  it("follows a positive diagonal unit vector", () => {
    const half = 46341;
    const diagonal: StormSchedule = { ...schedule, unitDirection: { x: half, y: half } };
    expect(exposure(diagonal, 110, { x: 6, y: 6 }, open)).toBe(3);
    expect(exposure(diagonal, 110, { x: 10, y: 10 }, open)).toBe(0);
  });
  it("exposes exactly the hand-counted cells over a sweep", () => {
    const hits: number[] = [];
    for (let t = 90; t < 160; t += 7)
      for (let y = 0; y < 8; y++)
        for (let x = 0; x < 64; x += 3) hits.push(exposure(schedule, t, { x, y }, open));
    const exposed = hits.filter((damage) => damage > 0);
    expect(exposed).toHaveLength(72);
    expect(exposed.reduce((sum, damage) => sum + damage, 0)).toBe(216);
  });
});
