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
  direction: { x: fromInt(1), y: 0 },
  width: fromInt(4),
  damagePerTick: 3,
};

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
  it("is deterministic for the same schedule", () => {
    expect(frontDistance(schedule, 123)).toBe(frontDistance({ ...schedule }, 123));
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
    const vertical: StormSchedule = { ...schedule, direction: { x: 0, y: fromInt(1) } };
    expect(exposure(vertical, tick, { x: 0, y: 8 }, open)).toBe(3);
    expect(exposure(vertical, tick, { x: 8, y: 0 }, open)).toBe(0);
  });
});
