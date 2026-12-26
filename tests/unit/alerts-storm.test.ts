import { describe, expect, it } from "vitest";
import { stormPhase, type StormSchedule } from "../../src/sim/storm";
import { stormAlert } from "../../src/ui/alerts";
import { schedule } from "./support/alertFixtures";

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
    expect(labelFor(1, -Infinity)).toBe("none");
    expect(labelFor(Infinity, 0)).toBe("none");
    expect(labelFor(-Infinity, 0)).toBe("none");
  });
});

describe("stormAlert phase thresholds match the sim schedule", () => {
  const alertPhaseToSim = { warning: "warning", active: "active" } as const;
  const schedules = [
    { startTick: 100, warningTicks: 20, durationTicks: 50 },
    { startTick: 137, warningTicks: 41, durationTicks: 13 },
    { startTick: 60, warningTicks: 60, durationTicks: 1 },
  ];

  it.each(schedules)("agrees with stormPhase at every tick for %o", (timing) => {
    const alertSchedule = schedule(timing);
    const simSchedule: StormSchedule = {
      ...alertSchedule,
      speed: 0,
      startOffset: 0,
      width: 0,
      damagePerTick: 0,
    };
    for (let tick = 0; tick <= 220; tick++) {
      const phase = stormAlert(alertSchedule, tick)?.phase;
      const simPhase = stormPhase(simSchedule, tick);
      const expected =
        simPhase === "idle" || simPhase === "done" ? undefined : alertPhaseToSim[simPhase];
      expect(phase, `tick ${tick}`).toBe(expected);
    }
  });
});
