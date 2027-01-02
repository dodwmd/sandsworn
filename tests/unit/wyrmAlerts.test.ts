import { describe, expect, it } from "vitest";
import rulesJson from "../../src/data/rules.json";
import { loadRules } from "../../src/data/rules";
import { INITIAL_ALERT_STATE, advanceAlerts, alertConfigFrom } from "../../src/ui/alerts";
import { alertedUnitIds } from "../../src/ui/alertedUnits";
import { jumpTarget, wyrmSignals, type WyrmAlert } from "../../src/ui/wyrmAlerts";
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

  it.each([
    ["a numeric string", "3"],
    ["true", true],
    ["an array", []],
    ["null", null],
  ])("treats %s as no coordinate", (_name, value) => {
    const event = { type: "wyrmSign", x: value, y: value };
    expect(wyrmSignals([event])).toEqual([{ severity: "sighted", x: null, y: null }]);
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

  it("keeps hunting over sighted in either order within one tick", () => {
    const warningFirst = input([warning(1, 1), sign(2, 2)]);
    const signFirst = input([sign(2, 2), warning(1, 1)]);
    for (const both of [warningFirst, signFirst]) {
      const { alerts } = advanceAlerts(INITIAL_ALERT_STATE, both, config, 0);
      expect(wyrmOf(alerts)).toMatchObject({ severity: "hunting", x: 1, y: 1 });
    }
  });

  it("a later sign refreshes a live hunting banner without downgrading it", () => {
    const hunting = advanceAlerts(INITIAL_ALERT_STATE, input([warning(1, 1)]), config, 0);
    const later = advanceAlerts(hunting.state, input([sign(5, 6)]), config, 20);
    expect(wyrmOf(later.alerts)).toMatchObject({ severity: "hunting", x: 5, y: 6 });
    expect(later.state.banner?.expiresAtTick).toBe(80);
  });

  it("a warning upgrades a live sighted banner and a sign after expiry starts sighted", () => {
    const sighted = advanceAlerts(INITIAL_ALERT_STATE, input([sign(1, 1)]), config, 0);
    const upgraded = advanceAlerts(sighted.state, input([warning(2, 2)]), config, 10);
    expect(wyrmOf(upgraded.alerts)).toMatchObject({ severity: "hunting" });
    const afterExpiry = advanceAlerts(upgraded.state, input([sign(3, 3)]), config, 70);
    expect(wyrmOf(afterExpiry.alerts)).toMatchObject({ severity: "sighted", x: 3 });
  });

  it("uses wyrmBannerTicks from the config", () => {
    const longer = { ...config, wyrmBannerTicks: 7 };
    const fired = advanceAlerts(INITIAL_ALERT_STATE, input([sign(1, 1)]), longer, 0);
    expect(fired.state.banner?.expiresAtTick).toBe(7);
  });

  it("lists the storm before the wyrm banner", () => {
    const withStorm = { ...input([sign(1, 1)]), storm: schedule() };
    const { alerts } = advanceAlerts(INITIAL_ALERT_STATE, withStorm, config, 800);
    expect(alerts[0]).toMatchObject({ phase: "warning" });
    expect(alerts[1]).toMatchObject({ kind: "wyrm" });
  });
});

describe("alertConfigFrom", () => {
  it("takes both lifetimes from the bundled rules", () => {
    const rules = loadRules(rulesJson).wyrmAlert;
    expect(alertConfigFrom(rules)).toEqual({
      wyrmBannerTicks: rules.bannerTicks,
      minimapPingTicks: rules.minimapPingTicks,
    });
    expect(alertConfigFrom({ bannerTicks: 3, minimapPingTicks: 4 })).toEqual({
      wyrmBannerTicks: 3,
      minimapPingTicks: 4,
    });
  });
});

describe("jump and highlight", () => {
  it("jumps to the danger location", () => {
    const { alerts } = advanceAlerts(INITIAL_ALERT_STATE, input([sign(12, 7)]), config, 0);
    const alert = wyrmOf(alerts);
    expect(alert && jumpTarget(alert)).toEqual({ x: 12, y: 7 });
  });

  it("reports only the viewer's alerted units for selection highlighting", () => {
    const units = [
      { id: 1, owner: 0, alerted: true },
      { id: 2, owner: 0, alerted: false },
      { id: 3, owner: 0, alerted: true },
      { id: 4, owner: 1, alerted: true },
    ];
    expect(alertedUnitIds(units, 0)).toEqual([1, 3]);
  });
});
