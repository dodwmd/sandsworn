import { describe, expect, it } from "vitest";
import {
  DEFAULT_ALERT_CONFIG,
  INITIAL_ALERT_STATE,
  advanceAlerts,
  stormAlert,
  wyrmAlert,
  type AlertConfig,
  type AlertInput,
  type AlertState,
  type Point,
  type StormTiming,
} from "../../src/ui/alerts";

const FIXED_ONE = 65536;
const dir = (x: number, y: number): { x: number; y: number } => ({
  x: Math.round(x * FIXED_ONE),
  y: Math.round(y * FIXED_ONE),
});

function schedule(overrides: Partial<StormTiming> = {}): StormTiming {
  return {
    startTick: 1000,
    warningTicks: 300,
    durationTicks: 400,
    unitDirection: dir(0, -1),
    ...overrides,
  };
}

const at = (id: number, x: number, y: number): Point => ({ id, x, y });

describe("stormAlert phases", () => {
  it("is null while idle, one tick before warning starts", () => {
    expect(stormAlert(schedule(), 0)).toBeNull();
    expect(stormAlert(schedule(), 699)).toBeNull();
  });

  it("starts warning exactly at startTick - warningTicks", () => {
    expect(stormAlert(schedule(), 700)).toEqual({
      phase: "warning",
      secondsLeft: 15,
      direction: "N",
      cue: "storm-warning",
    });
  });

  it("is still warning one tick before the storm starts", () => {
    expect(stormAlert(schedule(), 999)).toEqual({
      phase: "warning",
      secondsLeft: 1,
      direction: "N",
      cue: "storm-warning",
    });
  });

  it("is active exactly at startTick and until the last tick of the duration", () => {
    const active = { phase: "active", cue: "storm-warning" };
    expect(stormAlert(schedule(), 1000)).toEqual(active);
    expect(stormAlert(schedule(), 1399)).toEqual(active);
  });

  it("is null once done, exactly at startTick + durationTicks", () => {
    expect(stormAlert(schedule(), 1400)).toBeNull();
    expect(stormAlert(schedule(), 5000)).toBeNull();
  });
});

describe("stormAlert seconds", () => {
  const secondsAt = (tick: number): number | undefined => {
    const alert = stormAlert(schedule(), tick);
    return alert?.phase === "warning" ? alert.secondsLeft : undefined;
  };

  it("rounds up at 20 ticks per second", () => {
    expect(secondsAt(980)).toBe(1);
    expect(secondsAt(979)).toBe(2);
    expect(secondsAt(981)).toBe(1);
    expect(secondsAt(999)).toBe(1);
    expect(secondsAt(960)).toBe(2);
    expect(secondsAt(959)).toBe(3);
    expect(secondsAt(701)).toBe(15);
  });

  it("uses the remaining ticks, not elapsed ticks", () => {
    const early = schedule({ startTick: 500, warningTicks: 140 });
    expect(stormAlert(early, 400)).toMatchObject({ secondsLeft: 5 });
    expect(stormAlert(early, 399)).toMatchObject({ secondsLeft: 6 });
  });
});

describe("stormAlert direction", () => {
  const labelFor = (x: number, y: number): string | undefined => {
    const alert = stormAlert(schedule({ unitDirection: dir(x, y) }), 800);
    return alert?.phase === "warning" ? alert.direction : undefined;
  };
  const d = Math.SQRT1_2;

  it("maps the eight compass points, y growing southwards", () => {
    expect(labelFor(0, -1)).toBe("N");
    expect(labelFor(d, -d)).toBe("NE");
    expect(labelFor(1, 0)).toBe("E");
    expect(labelFor(d, d)).toBe("SE");
    expect(labelFor(0, 1)).toBe("S");
    expect(labelFor(-d, d)).toBe("SW");
    expect(labelFor(-1, 0)).toBe("W");
    expect(labelFor(-d, -d)).toBe("NW");
  });

  it("switches sector at 22.5 degrees", () => {
    const rad = (deg: number): number => (deg * Math.PI) / 180;
    const heading = (deg: number): string | undefined =>
      labelFor(Math.sin(rad(deg)), -Math.cos(rad(deg)));
    expect(heading(22)).toBe("N");
    expect(heading(23)).toBe("NE");
    expect(heading(67)).toBe("NE");
    expect(heading(68)).toBe("E");
    expect(heading(-22)).toBe("N");
    expect(heading(-23)).toBe("NW");
    expect(heading(337)).toBe("NW");
  });
});

describe("wyrmAlert", () => {
  const wyrms = [at(7, 0, 0)];

  it("fires strictly under warnDistance", () => {
    expect(wyrmAlert(wyrms, [at(1, 9, 0)], 10)).toMatchObject({ wyrmId: 7, unitId: 1 });
    expect(wyrmAlert(wyrms, [at(1, 10, 0)], 10)).toBeNull();
    expect(wyrmAlert(wyrms, [at(1, 11, 0)], 10)).toBeNull();
  });

  it("reports the euclidean distance and the wyrm cue", () => {
    expect(wyrmAlert(wyrms, [at(1, 3, 4)], 10)).toEqual({
      wyrmId: 7,
      unitId: 1,
      distance: 5,
      cue: "wyrm-warning",
    });
  });

  it("returns null without wyrms or units", () => {
    expect(wyrmAlert([], [at(1, 0, 0)], 10)).toBeNull();
    expect(wyrmAlert(wyrms, [], 10)).toBeNull();
  });

  it("picks the nearest pair across all wyrms and units", () => {
    const result = wyrmAlert(
      [at(3, 0, 0), at(4, 50, 50)],
      [at(10, 8, 0), at(11, 51, 52), at(12, 0, 6)],
      10,
    );
    expect(result).toMatchObject({ wyrmId: 4, unitId: 11 });
  });

  it("breaks distance ties by lowest wyrm id, then lowest unit id", () => {
    const tiedWyrms = [at(9, 5, 0), at(2, -5, 0)];
    expect(wyrmAlert(tiedWyrms, [at(30, 0, 0)], 10)).toMatchObject({ wyrmId: 2, unitId: 30 });
    expect(wyrmAlert([at(5, 0, 0)], [at(8, 4, 0), at(6, -4, 0)], 10)).toMatchObject({
      wyrmId: 5,
      unitId: 6,
    });
  });
});

const config: AlertConfig = { warnDistance: 10, wyrmBannerTicks: 60 };
const nobody: Point[] = [];

function input(wyrmX: number | null, overrides: Partial<AlertInput> = {}): AlertInput {
  return {
    storm: null,
    wyrms: wyrmX === null ? nobody : [at(7, wyrmX, 0)],
    ownUnits: [at(1, 0, 0)],
    ...overrides,
  };
}

function step(
  state: AlertState,
  tick: number,
  wyrmX: number | null,
  extra = {},
): ReturnType<typeof advanceAlerts> {
  return advanceAlerts(state, input(wyrmX, extra), config, tick);
}

describe("default config", () => {
  it("documents a warn distance and a banner lifetime", () => {
    expect(DEFAULT_ALERT_CONFIG).toEqual({ warnDistance: 12, wyrmBannerTicks: 100 });
  });
});

describe("wyrm warning fires once per approach", () => {
  it("fires on entering range and not again while staying in range", () => {
    const first = step(INITIAL_ALERT_STATE, 10, 9);
    expect(first.alerts).toHaveLength(1);
    const second = step(first.state, 11, 8);
    expect(second.alerts).toHaveLength(1);
    expect(second.alerts[0]).toBe(first.alerts[0]);
  });

  it("does not fire at exactly warnDistance", () => {
    expect(step(INITIAL_ALERT_STATE, 10, 10).alerts).toEqual([]);
  });

  it("fires when a wyrm that paused at exactly warnDistance moves closer", () => {
    const paused = step(INITIAL_ALERT_STATE, 0, 10);
    expect(step(paused.state, 1, 9).alerts).toHaveLength(1);
  });

  it("stays silent while retreating between warnDistance and warnDistance + 2", () => {
    let result = step(INITIAL_ALERT_STATE, 0, 9);
    result = step(result.state, 100, 12);
    result = step(result.state, 101, 9);
    expect(result.alerts).toEqual([]);
  });

  it("re-arms only when distance exceeds warnDistance + 2", () => {
    let result = step(INITIAL_ALERT_STATE, 0, 9);
    result = step(result.state, 200, 12.5);
    result = step(result.state, 201, 9);
    expect(result.alerts).toHaveLength(1);
  });

  it("does not re-arm at exactly warnDistance + 2", () => {
    let result = step(INITIAL_ALERT_STATE, 0, 9);
    result = step(result.state, 200, 12);
    result = step(result.state, 201, 9);
    expect(result.alerts).toEqual([]);
  });

  it("re-arms when the wyrm disappears", () => {
    let result = step(INITIAL_ALERT_STATE, 0, 9);
    result = step(result.state, 200, null);
    result = step(result.state, 201, 9);
    expect(result.alerts).toHaveLength(1);
  });

  it("tracks wyrms independently", () => {
    const two = (xa: number, xb: number): AlertInput => ({
      storm: null,
      wyrms: [at(7, xa, 0), at(8, xb, 0)],
      ownUnits: [at(1, 0, 0)],
    });
    let result = advanceAlerts(INITIAL_ALERT_STATE, two(9, 40), config, 0);
    expect(result.alerts[0]).toMatchObject({ wyrmId: 7 });
    result = advanceAlerts(result.state, two(9, 5), config, 200);
    expect(result.alerts[0]).toMatchObject({ wyrmId: 8, distance: 5 });
  });

  it("raises a single alert when two wyrms arrive together, nearest first", () => {
    const both: AlertInput = {
      storm: null,
      wyrms: [at(7, 9, 0), at(8, 4, 0)],
      ownUnits: [at(1, 0, 0)],
    };
    const first = advanceAlerts(INITIAL_ALERT_STATE, both, config, 0);
    expect(first.alerts).toHaveLength(1);
    expect(first.alerts[0]).toMatchObject({ wyrmId: 8 });
    const next = advanceAlerts(first.state, both, config, 1);
    expect(next.alerts[0]).toBe(first.alerts[0]);
  });
});

describe("wyrm alert expiry", () => {
  it("is visible for wyrmBannerTicks ticks and gone exactly at the expiry tick", () => {
    const fired = step(INITIAL_ALERT_STATE, 100, 9);
    expect(step(fired.state, 159, 9).alerts).toHaveLength(1);
    expect(step(fired.state, 160, 9).alerts).toEqual([]);
    expect(step(fired.state, 161, 9).alerts).toEqual([]);
  });

  it("clears the stale banner from state so it cannot reappear", () => {
    const fired = step(INITIAL_ALERT_STATE, 100, 9);
    const expired = step(fired.state, 160, 9);
    expect(expired.state.banner).toBeNull();
    const later = step(expired.state, 159, 9);
    expect(later.alerts).toEqual([]);
  });

  it("a new approach replaces the banner and restarts its lifetime", () => {
    let result = step(INITIAL_ALERT_STATE, 100, 9);
    result = step(result.state, 120, 20);
    result = step(result.state, 130, 9);
    expect(result.state.banner?.expiresAtTick).toBe(190);
    expect(step(result.state, 189, 9).alerts).toHaveLength(1);
    expect(step(result.state, 190, 9).alerts).toEqual([]);
  });

  it("keeps the banner when the wyrm is gone before expiry", () => {
    const fired = step(INITIAL_ALERT_STATE, 100, 9);
    expect(step(fired.state, 130, null).alerts).toHaveLength(1);
  });
});

describe("overlapping alerts", () => {
  const warning = schedule();

  it("lists the storm before the wyrm warning", () => {
    const result = step(INITIAL_ALERT_STATE, 800, 9, { storm: warning });
    expect(result.alerts).toHaveLength(2);
    expect(result.alerts[0]).toMatchObject({ phase: "warning" });
    expect(result.alerts[1]).toMatchObject({ wyrmId: 7 });
  });

  it("lists the active storm before the wyrm warning", () => {
    const result = step(INITIAL_ALERT_STATE, 1100, 9, { storm: warning });
    expect(result.alerts[0]).toEqual({ phase: "active", cue: "storm-warning" });
    expect(result.alerts[1]).toMatchObject({ wyrmId: 7 });
  });

  it("drops the storm alert when it is done but keeps the wyrm banner", () => {
    const fired = step(INITIAL_ALERT_STATE, 1390, 9, { storm: warning });
    const result = step(fired.state, 1400, 9, { storm: warning });
    expect(result.alerts).toHaveLength(1);
    expect(result.alerts[0]).toMatchObject({ wyrmId: 7 });
  });

  it("works without a storm schedule", () => {
    expect(step(INITIAL_ALERT_STATE, 5, null).alerts).toEqual([]);
  });
});
