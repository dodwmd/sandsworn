import { describe, expect, it } from "vitest";
import { INITIAL_ALERT_STATE, advanceAlerts } from "../../src/ui/alerts";
import { alertedUnitIds } from "../../src/ui/alertedUnits";
import { jumpTarget, type WyrmAlert } from "../../src/ui/wyrmAlerts";
import { config, input, schedule, sign, warning } from "./support/alertFixtures";

const wyrmOf = (alerts: ReturnType<typeof advanceAlerts>["alerts"]): WyrmAlert | undefined =>
  alerts.find((alert): alert is WyrmAlert => "kind" in alert);

describe("wyrm alerts from sim events", () => {
  it("turns a wyrmSign into a sighted alert with location and alerted count", () => {
    const { alerts } = advanceAlerts(INITIAL_ALERT_STATE, input([sign(12, 7)], 3), config, 10);
    expect(wyrmOf(alerts)).toEqual({
      kind: "wyrm",
      severity: "sighted",
      x: 12,
      y: 7,
      alertedCount: 3,
      cue: "wyrm-warning",
    });
  });

  it("turns a wyrmWarning into a hunting alert", () => {
    const { alerts } = advanceAlerts(INITIAL_ALERT_STATE, input([warning(4, 5)]), config, 10);
    expect(wyrmOf(alerts)).toMatchObject({ severity: "hunting", x: 4, y: 5 });
  });

  it("keeps a redacted warning as an alert without a location", () => {
    const redacted = { type: "wyrmWarning" };
    const { alerts } = advanceAlerts(INITIAL_ALERT_STATE, input([redacted]), config, 10);
    const alert = wyrmOf(alerts);
    expect(alert).toMatchObject({ x: null, y: null });
    expect(alert && jumpTarget(alert)).toBeNull();
  });

  it("raises nothing from unrelated events or without any event", () => {
    const other = { type: "buildComplete" };
    expect(advanceAlerts(INITIAL_ALERT_STATE, input([other]), config, 0).alerts).toEqual([]);
    expect(advanceAlerts(INITIAL_ALERT_STATE, input(), config, 0).alerts).toEqual([]);
  });

  it("ignores non-finite coordinates", () => {
    const { alerts } = advanceAlerts(INITIAL_ALERT_STATE, input([sign(NaN, 2)]), config, 0);
    expect(wyrmOf(alerts)).toMatchObject({ x: null, y: 2 });
  });
});

describe("banner lifetime", () => {
  it("lasts exactly wyrmBannerTicks", () => {
    const fired = advanceAlerts(INITIAL_ALERT_STATE, input([sign(1, 1)]), config, 100);
    expect(advanceAlerts(fired.state, input(), config, 159).alerts).toHaveLength(1);
    expect(advanceAlerts(fired.state, input(), config, 160).alerts).toEqual([]);
  });

  it("a repeated event refreshes the banner and does not stack", () => {
    const first = advanceAlerts(INITIAL_ALERT_STATE, input([sign(1, 1)]), config, 100);
    const again = advanceAlerts(first.state, input([sign(2, 2)]), config, 140);
    expect(again.alerts).toHaveLength(1);
    expect(again.state.banner?.expiresAtTick).toBe(200);
    expect(wyrmOf(again.alerts)).toMatchObject({ x: 2, y: 2 });
    expect(advanceAlerts(again.state, input(), config, 199).alerts).toHaveLength(1);
  });

  it("follows the live alerted count while the banner shows", () => {
    const first = advanceAlerts(INITIAL_ALERT_STATE, input([sign(1, 1)], 2), config, 0);
    const later = advanceAlerts(first.state, input([], 5), config, 1);
    expect(wyrmOf(later.alerts)).toMatchObject({ alertedCount: 5 });
  });

  it("keeps hunting over sighted when both arrive in one tick", () => {
    const both = input([warning(1, 1), sign(2, 2)]);
    expect(wyrmOf(advanceAlerts(INITIAL_ALERT_STATE, both, config, 0).alerts)).toMatchObject({
      severity: "hunting",
      x: 1,
    });
  });

  it("lists the storm before the wyrm banner", () => {
    const withStorm = { ...input([sign(1, 1)]), storm: schedule() };
    const { alerts } = advanceAlerts(INITIAL_ALERT_STATE, withStorm, config, 800);
    expect(alerts[0]).toMatchObject({ phase: "warning" });
    expect(alerts[1]).toMatchObject({ kind: "wyrm" });
  });
});

describe("jump and highlight", () => {
  it("jumps to the danger location", () => {
    const { alerts } = advanceAlerts(INITIAL_ALERT_STATE, input([sign(12, 7)]), config, 0);
    const alert = wyrmOf(alerts);
    expect(alert && jumpTarget(alert)).toEqual({ x: 12, y: 7 });
  });

  it("reports the alerted units for selection highlighting", () => {
    const units = [
      { id: 1, alerted: true },
      { id: 2, alerted: false },
      { id: 3, alerted: true },
    ];
    expect(alertedUnitIds(units)).toEqual([1, 3]);
  });
});
