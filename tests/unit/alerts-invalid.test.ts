import { describe, expect, it } from "vitest";
import {
  INITIAL_ALERT_STATE,
  advanceAlerts,
  wyrmAlert,
  type AlertConfig,
  type AlertInput,
  type Point,
} from "../../src/ui/alerts";

const at = (id: number, x: number, y: number): Point => ({ id, x, y });
const config: AlertConfig = { warnDistance: 10, wyrmBannerTicks: 60 };

function input(wyrmX: number | null, overrides: Partial<AlertInput> = {}): AlertInput {
  return {
    storm: null,
    wyrms: wyrmX === null ? [] : [at(7, wyrmX, 0)],
    ownUnits: [at(1, 0, 0)],
    ...overrides,
  };
}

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
    const negative: AlertConfig = { warnDistance: -5, wyrmBannerTicks: 60 };
    const result = advanceAlerts(INITIAL_ALERT_STATE, input(1), negative, 0);
    expect(result.alerts).toEqual([]);
  });

  it("still alerts for a real wyrm next to a NaN one", () => {
    const mixed = input(null, { wyrms: [at(3, NaN, 0), at(7, 1, 0)] });
    expect(advanceAlerts(INITIAL_ALERT_STATE, mixed, config, 0).alerts).toHaveLength(1);
  });
});
