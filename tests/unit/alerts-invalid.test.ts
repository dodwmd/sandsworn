import { describe, expect, it } from "vitest";
import { INITIAL_ALERT_STATE, advanceAlerts, wyrmAlert } from "../../src/ui/alerts";
import { at, config, input } from "./support/alertFixtures";

describe("unusable alert input", () => {
  const unit = [at(1, 1, 0)];

  it("skips pairs with a non-finite distance without hiding a real alert", () => {
    const expected = { wyrmId: 5, unitId: 1, distance: 1 };
    expect(wyrmAlert([at(5, 0, 0), at(3, NaN, 0)], unit, 10)).toMatchObject(expected);
    expect(wyrmAlert([at(5, 0, 0), at(3, 0, NaN)], unit, 10)).toMatchObject(expected);
    expect(wyrmAlert([at(5, 0, 0), at(3, Infinity, 0)], unit, 10)).toMatchObject(expected);
    expect(wyrmAlert([at(3, NaN, 0)], unit, 10)).toBeNull();
  });

  it("never warns when warnDistance is negative, zero, NaN or infinite", () => {
    const origin = [at(7, 0, 0)];
    expect(wyrmAlert(origin, unit, -5)).toBeNull();
    expect(wyrmAlert(origin, unit, 0)).toBeNull();
    expect(wyrmAlert(origin, unit, NaN)).toBeNull();
    expect(wyrmAlert(origin, unit, Infinity)).toBeNull();
  });

  it("raises no banner for a negative warnDistance", () => {
    const negative = { ...config, warnDistance: -5 };
    const result = advanceAlerts(INITIAL_ALERT_STATE, input(1), negative, 0);
    expect(result.alerts).toEqual([]);
  });

  it("still alerts for a real wyrm next to a NaN one", () => {
    const mixed = input(null, { wyrms: [at(3, NaN, 0), at(7, 1, 0)] });
    expect(advanceAlerts(INITIAL_ALERT_STATE, mixed, config, 0).alerts).toHaveLength(1);
  });
});
