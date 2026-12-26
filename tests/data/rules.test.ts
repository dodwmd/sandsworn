import { describe, expect, it } from "vitest";
import rulesJson from "../../src/data/rules.json";
import { loadRules } from "../../src/data/rules";

describe("loadRules", () => {
  it("loads the shipped rules as positive integers", () => {
    const rules = loadRules(rulesJson);
    expect(Number.isInteger(rules.lowPowerBuildSpeed)).toBe(true);
    expect(rules.lowPowerBuildSpeed).toBeGreaterThan(0);
    expect(rules.lowPowerBuildSpeed).toBeLessThan(1000);
    expect(Number.isInteger(rules.queueLimit)).toBe(true);
    expect(rules.queueLimit).toBeGreaterThan(0);
  });

  it.each([
    ["a fractional factor", { lowPowerBuildSpeed: 500.5, queueLimit: 5 }],
    ["a zero factor", { lowPowerBuildSpeed: 0, queueLimit: 5 }],
    ["a factor above baseline", { lowPowerBuildSpeed: 1001, queueLimit: 5 }],
    ["a zero queue limit", { lowPowerBuildSpeed: 500, queueLimit: 0 }],
    ["a missing field", { queueLimit: 5 }],
    ["an unknown field", { lowPowerBuildSpeed: 500, queueLimit: 5, extra: 1 }],
    ["a non-object", 7],
  ])("rejects %s", (_name, raw) => {
    expect(() => loadRules(raw)).toThrow(/rules/);
  });

  it("accepts the baseline factor", () => {
    expect(loadRules({ lowPowerBuildSpeed: 1000, queueLimit: 1 })).toEqual({
      lowPowerBuildSpeed: 1000,
      queueLimit: 1,
    });
  });
});
