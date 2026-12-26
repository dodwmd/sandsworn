import { describe, expect, it } from "vitest";
import { stormAlert, type StormTiming } from "../../src/ui/alerts";

function schedule(overrides: Partial<StormTiming> = {}): StormTiming {
  return {
    startTick: 1000,
    warningTicks: 300,
    durationTicks: 400,
    unitDirection: { x: 0, y: -1 },
    ...overrides,
  };
}

describe("stormAlert direction", () => {
  const labelFor = (x: number, y: number): string | undefined => {
    const alert = stormAlert(schedule({ unitDirection: { x, y } }), 800);
    return alert?.phase === "warning" ? (alert.from ?? "none") : undefined;
  };
  const d = Math.SQRT1_2;

  it("names the side the front comes from, opposite its travel heading", () => {
    expect(labelFor(0, -1)).toBe("S");
    expect(labelFor(d, -d)).toBe("SW");
    expect(labelFor(1, 0)).toBe("W");
    expect(labelFor(d, d)).toBe("NW");
    expect(labelFor(0, 1)).toBe("N");
    expect(labelFor(-d, d)).toBe("NE");
    expect(labelFor(-1, 0)).toBe("E");
    expect(labelFor(-d, -d)).toBe("SE");
  });

  it("switches sector at 22.5 degrees of heading", () => {
    const rad = (deg: number): number => (deg * Math.PI) / 180;
    const heading = (deg: number): string | undefined =>
      labelFor(Math.sin(rad(deg)), -Math.cos(rad(deg)));
    expect(heading(22)).toBe("S");
    expect(heading(23)).toBe("SW");
    expect(heading(67)).toBe("SW");
    expect(heading(68)).toBe("W");
    expect(heading(112)).toBe("W");
    expect(heading(113)).toBe("NW");
    expect(heading(157)).toBe("NW");
    expect(heading(158)).toBe("N");
    expect(heading(202)).toBe("N");
    expect(heading(203)).toBe("NE");
    expect(heading(247)).toBe("NE");
    expect(heading(248)).toBe("E");
    expect(heading(292)).toBe("E");
    expect(heading(293)).toBe("SE");
    expect(heading(337)).toBe("SE");
    expect(heading(338)).toBe("S");
    expect(heading(-22)).toBe("S");
    expect(heading(-23)).toBe("SE");
  });

  it("has no label for a zero or non-finite heading", () => {
    expect(labelFor(0, 0)).toBe("none");
    expect(labelFor(NaN, 1)).toBe("none");
    expect(labelFor(1, Infinity)).toBe("none");
  });
});

describe("stormAlert phase thresholds match the sim schedule", () => {
  const sim = schedule({ startTick: 100, warningTicks: 20, durationTicks: 50 });
  const phaseOf = (tick: number): string | undefined => stormAlert(sim, tick)?.phase;

  it("uses the same boundaries as stormPhase in the sim tests", () => {
    expect(phaseOf(79)).toBeUndefined();
    expect(phaseOf(80)).toBe("warning");
    expect(phaseOf(99)).toBe("warning");
    expect(phaseOf(100)).toBe("active");
    expect(phaseOf(149)).toBe("active");
    expect(phaseOf(150)).toBeUndefined();
  });
});
