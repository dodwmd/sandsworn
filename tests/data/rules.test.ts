import { describe, expect, it } from "vitest";
import rulesJson from "../../src/data/rules.json";
import { MAX_MOVE_VIBRATION } from "../../src/data/limits";
import { loadRules } from "../../src/data/rules";
import { MAX_VIBRATION } from "../../src/sim/vibration";

const valid = { lowPowerBuildSpeed: 500, queueLimit: 5, moveVibration: 4 };

describe("loadRules", () => {
  it("loads the shipped rules as positive integers", () => {
    const rules = loadRules(rulesJson);
    expect(Number.isInteger(rules.lowPowerBuildSpeed)).toBe(true);
    expect(rules.lowPowerBuildSpeed).toBeGreaterThan(0);
    expect(rules.lowPowerBuildSpeed).toBeLessThan(1000);
    expect(Number.isInteger(rules.queueLimit)).toBe(true);
    expect(rules.queueLimit).toBeGreaterThan(0);
    expect(Number.isInteger(rules.moveVibration)).toBe(true);
    expect(rules.moveVibration).toBeGreaterThan(0);
    expect(rules.moveVibration).toBeLessThanOrEqual(255);
  });

  it.each([
    ["a fractional factor", { ...valid, lowPowerBuildSpeed: 500.5 }],
    ["a zero factor", { ...valid, lowPowerBuildSpeed: 0 }],
    ["a factor above baseline", { ...valid, lowPowerBuildSpeed: 1001 }],
    ["a zero queue limit", { ...valid, queueLimit: 0 }],
    ["a missing field", { queueLimit: 5, moveVibration: 4 }],
    ["a missing moveVibration", { lowPowerBuildSpeed: 500, queueLimit: 5 }],
    ["a zero moveVibration", { ...valid, moveVibration: 0 }],
    ["a fractional moveVibration", { ...valid, moveVibration: 1.5 }],
    ["a moveVibration above the vibration ceiling", { ...valid, moveVibration: 256 }],
    ["an unknown field", { ...valid, extra: 1 }],
    ["a non-object", 7],
  ])("rejects %s", (_name, raw) => {
    expect(() => loadRules(raw)).toThrow(/rules/);
  });

  it("caps the move vibration at the vibration ceiling", () => {
    expect(MAX_MOVE_VIBRATION).toBe(MAX_VIBRATION);
  });

  it("accepts the baseline factor", () => {
    const edge = { lowPowerBuildSpeed: 1000, queueLimit: 1, moveVibration: 255 };
    expect(loadRules(edge)).toEqual(edge);
  });
});
