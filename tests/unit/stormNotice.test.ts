import { describe, expect, it } from "vitest";
import type { StormDef } from "../../src/data/schema";
import { createStormNotice } from "../../src/game/stormNotice";
import type { SnapshotMessage } from "../../src/game/protocol";
import { TICKS_PER_SECOND } from "../../src/shared/tickRate";
import { stormScheduleOf } from "../../src/sim/stormSchedule";
import { snapshotOfRows } from "./support/snapshotFixtures";

const MAP = { width: 40, height: 24 };
const WARNING = 30 * TICKS_PER_SECOND;
const START = 100 * TICKS_PER_SECOND;
const DURATION = 20 * TICKS_PER_SECOND;

const base: StormDef = {
  warnTicks: WARNING,
  startTick: START,
  durationTicks: DURATION,
  dir: 0,
  speed: 250,
  width: 6,
  damage: 1,
};
const fromWest = stormScheduleOf(base, MAP);
const fromNorth = stormScheduleOf({ ...base, startTick: START + DURATION, dir: 90 }, MAP);

function at(tick: number, events: SnapshotMessage["events"] = []): SnapshotMessage {
  return { ...snapshotOfRows(tick, []), events };
}

describe("storm strip text", () => {
  it("is empty before the warning starts", () => {
    const notice = createStormNotice([fromWest], 0);
    expect(notice.observe(at(START - WARNING - 1)).strip).toBe("");
  });

  it("counts down in minutes and seconds with the side the storm comes from", () => {
    const notice = createStormNotice([fromWest], 0);
    expect(notice.observe(at(START - 25 * TICKS_PER_SECOND)).strip).toBe(
      "Glass storm in 0:25 from the W",
    );
    expect(notice.observe(at(START - 5 * TICKS_PER_SECOND)).strip).toBe(
      "Glass storm in 0:05 from the W",
    );
  });

  it("omits the side when the storm has no usable heading", () => {
    const still = { ...fromWest, unitDirection: { x: 0, y: 0 } };
    const notice = createStormNotice([still], 0);
    expect(notice.observe(at(START - 25 * TICKS_PER_SECOND)).strip).toBe("Glass storm in 0:25");
  });

  it("names the side from the storm heading", () => {
    const notice = createStormNotice([fromNorth], 0);
    expect(notice.observe(at(START + DURATION - 10 * TICKS_PER_SECOND)).strip).toBe(
      "Glass storm in 0:10 from the N",
    );
  });

  it("rounds a part second up, never showing 0:00 while still warning", () => {
    const notice = createStormNotice([fromWest], 0);
    expect(notice.observe(at(START - 1)).strip).toBe("Glass storm in 0:01 from the W");
  });

  it("reads Glass storm while it is active and hides once it has passed", () => {
    const notice = createStormNotice([fromWest], 0);
    expect(notice.observe(at(START)).strip).toBe("Glass storm");
    expect(notice.observe(at(START + DURATION - 1)).strip).toBe("Glass storm");
    expect(notice.observe(at(START + DURATION)).strip).toBe("");
  });

  it("shows nothing for a level without storms", () => {
    expect(createStormNotice([], 0).observe(at(START)).strip).toBe("");
  });

  it("shows the live storm when a later one is already warning", () => {
    const notice = createStormNotice([fromNorth, fromWest], 0);
    expect(notice.observe(at(START + 1)).strip).toBe("Glass storm");
  });
});

describe("units hit by the storm", () => {
  const hit = (id: number, owner: number): SnapshotMessage["events"][number] => ({
    type: "unitStormed",
    id,
    owner,
  });

  it("collects the ids the snapshot reports for the local player", () => {
    const notice = createStormNotice([fromWest], 0);
    const { stormed } = notice.observe(at(START + 1, [hit(4, 0), hit(9, 0)]));
    expect([...stormed].sort((a, b) => a - b)).toEqual([4, 9]);
  });

  it("ignores other owners and unrelated events", () => {
    const notice = createStormNotice([fromWest], 0);
    const { stormed } = notice.observe(
      at(START + 1, [hit(4, 1), { type: "unitDied", id: 5, owner: 0, x: 1, y: 1 }]),
    );
    expect(stormed.size).toBe(0);
  });

  it("forgets a unit that is no longer reported", () => {
    const notice = createStormNotice([fromWest], 0);
    notice.observe(at(START + 1, [hit(4, 0)]));
    expect(notice.observe(at(START + 2)).stormed.size).toBe(0);
  });
});
