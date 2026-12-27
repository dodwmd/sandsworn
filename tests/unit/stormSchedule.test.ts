import { describe, expect, it } from "vitest";
import type { StormDef } from "../../src/data/schema";
import { fromInt } from "../../src/sim/fixed";
import { stormScheduleOf } from "../../src/sim/stormSchedule";

const MAP = { width: 40, height: 24 };

const def: StormDef = {
  warnTicks: 60,
  startTick: 500,
  durationTicks: 200,
  dir: 0,
  speed: 1500,
  width: 6,
  damage: 4,
};

describe("stormScheduleOf unit conversion", () => {
  it("keeps ticks and damage and converts speed and width to 16.16 tiles", () => {
    const schedule = stormScheduleOf(def, MAP);
    expect(schedule.warningTicks).toBe(60);
    expect(schedule.startTick).toBe(500);
    expect(schedule.durationTicks).toBe(200);
    expect(schedule.damagePerTick).toBe(4);
    expect(schedule.speed).toBe(fromInt(1) + fromInt(1) / 2);
    expect(schedule.width).toBe(fromInt(6));
  });

  it("rounds an inexact speed down to whole 16.16 steps", () => {
    expect(stormScheduleOf({ ...def, speed: 1 }, MAP).speed).toBe(65);
  });

  it("converts the largest allowed speed without overflowing 16.16", () => {
    const schedule = stormScheduleOf({ ...def, speed: 10_000 }, MAP);
    expect(schedule.speed).toBe(fromInt(10));
  });
});

describe("stormScheduleOf heading", () => {
  const half = fromInt(1) / 2;
  const cos30 = 56_756;
  it.each([
    ["east", 0, fromInt(1), 0],
    ["south", 90, 0, fromInt(1)],
    ["west", 180, -fromInt(1), 0],
    ["north", 270, 0, -fromInt(1)],
    ["45 degrees", 45, 46_341, 46_341],
    ["30 degrees", 30, cos30, half],
    ["120 degrees", 120, -half, cos30],
    ["210 degrees", 210, -cos30, -half],
    ["300 degrees", 300, half, -cos30],
  ])("points %s at dir %s", (_label, dir, x, y) => {
    expect(stormScheduleOf({ ...def, dir }, MAP).unitDirection).toEqual({ x, y });
  });
});

describe("stormScheduleOf entry point", () => {
  it.each([
    ["east", 0, 0],
    ["south", 90, 0],
    ["west", 180, -fromInt(MAP.width - 1)],
    ["north", 270, -fromInt(MAP.height - 1)],
  ])("starts the front at the first cell it reaches when heading %s", (_label, dir, offset) => {
    expect(stormScheduleOf({ ...def, dir }, MAP).startOffset).toBe(offset);
  });
});
