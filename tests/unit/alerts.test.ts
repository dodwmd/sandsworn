import { describe, expect, it } from "vitest";
import { stormAlert } from "../../src/ui/alerts";
import { schedule } from "./support/alertFixtures";

describe("stormAlert phases", () => {
  it("is null while idle, one tick before warning starts", () => {
    expect(stormAlert(schedule(), 0)).toBeNull();
    expect(stormAlert(schedule(), 699)).toBeNull();
  });

  it("starts warning exactly at startTick - warningTicks", () => {
    expect(stormAlert(schedule(), 700)).toEqual({
      phase: "warning",
      secondsLeft: 15,
      from: "S",
      cue: "storm-warning",
    });
  });

  it("is still warning one tick before the storm starts", () => {
    expect(stormAlert(schedule(), 999)).toEqual({
      phase: "warning",
      secondsLeft: 1,
      from: "S",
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
