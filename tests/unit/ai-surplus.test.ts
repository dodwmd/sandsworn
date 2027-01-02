import { describe, expect, it } from "vitest";
import type { AiCommand, EnemyConfig } from "../../src/ai/types";
import { built, config, pending, plan, snapshot, unit } from "./support/aiFixtures";

const spending: EnemyConfig = {
  ...config,
  surplus: { bankThreshold: 500, maxSpareUnits: 3, units: ["infantry", "medium-tank"] },
};
const economy = built("power", "refinery", "barracks", "factory");
const BARRACKS = 22;
const FACTORY = 23;
const firstWaveTick = config.waves[0].tick;
const waveForce = [unit(41, "infantry"), unit(42, "infantry"), unit(43, "scout-buggy")];
const harvester = unit(46, "harvester", "harvesting");

function queued(
  units: ReturnType<typeof unit>[],
  supplies: number,
  ...held: ReturnType<typeof pending>[]
): AiCommand[] {
  const snap = snapshot({
    structures: economy,
    supplies,
    units: [harvester, ...waveForce, ...units],
    pendingUnits: held,
  });
  return plan(snap, spending, 0).filter((c) => c.type === "queueUnit");
}

const ALL_WAVES_SENT = { launchedWaves: spending.waves.length };

function launched(
  units: ReturnType<typeof unit>[],
  tick: number,
  memory?: typeof ALL_WAVES_SENT,
): AiCommand[] {
  const snap = snapshot({ structures: economy, units: [harvester, ...units] });
  return plan(snap, spending, tick, memory).filter((c) => c.type === "attackMove");
}

const train = (producerId: number, unitId: string): AiCommand => ({
  type: "queueUnit",
  player: 2,
  producerId,
  unitId,
});

describe("surplus production", () => {
  it("queues the first listed unit when the bank is above the threshold", () => {
    expect(queued([], 1000)).toEqual([train(BARRACKS, "infantry")]);
  });

  it("queues nothing while the bank is at or below the threshold", () => {
    expect(queued([], 500)).toEqual([]);
  });

  it("counts what is queued against the bank", () => {
    expect(queued([], 1000, pending("medium-tank", 300), pending("medium-tank", 300))).toEqual([]);
  });

  it("queues the type it holds fewest of", () => {
    expect(queued([unit(50, "infantry")], 2000)).toEqual([train(FACTORY, "medium-tank")]);
  });

  it("counts spare units still being built toward the cap", () => {
    expect(
      queued([unit(50, "infantry")], 2000, pending("medium-tank"), pending("infantry")),
    ).toEqual([]);
  });

  it("keeps the next wave's own units out of the spare count", () => {
    expect(queued([unit(50, "infantry")], 2000, pending("medium-tank"))).toEqual([
      train(BARRACKS, "infantry"),
    ]);
  });

  it("keeps a queued unit the next wave needs out of the spare count", () => {
    const snap = snapshot({
      structures: economy,
      supplies: 2000,
      units: [harvester],
      pendingUnits: [pending("medium-tank"), pending("medium-tank"), pending("medium-tank")],
    });
    const memory = { launchedWaves: 1 };
    const commands = plan(snap, spending, 0, memory).filter((c) => c.type === "queueUnit");
    expect(commands).toEqual([train(BARRACKS, "infantry")]);
  });

  it("does nothing when the level sets no surplus", () => {
    const snap = snapshot({
      structures: economy,
      supplies: 9000,
      units: [harvester, ...waveForce],
    });
    expect(plan(snap, config, 0)).toEqual([]);
  });
});

describe("surplus launch", () => {
  const spare = [unit(50, "infantry"), unit(51, "medium-tank"), unit(52, "infantry")];

  it("sends a full spare force as its own wave once the first wave is due", () => {
    expect(launched([...waveForce, ...spare], firstWaveTick)).toEqual([
      { type: "attackMove", unitIds: [41, 42, 43], x: 11, y: 57 },
    ]);
  });

  it("sends a full spare force that no wave is waiting for", () => {
    expect(launched(spare, firstWaveTick, ALL_WAVES_SENT)).toEqual([
      { type: "attackMove", unitIds: [50, 51, 52], x: 11, y: 57 },
    ]);
  });

  it("holds a spare force that is not full", () => {
    expect(launched(spare.slice(0, 2), firstWaveTick, ALL_WAVES_SENT)).toEqual([]);
  });

  it("holds a full spare force before the first wave is due", () => {
    expect(launched(spare, firstWaveTick - 1, ALL_WAVES_SENT)).toEqual([]);
  });

  it("does not send a spare unit that is already at the attack target", () => {
    const arrived = { ...spare[0], x: 12, y: 56 };
    expect(launched([arrived, spare[1], spare[2]], firstWaveTick, ALL_WAVES_SENT)).toEqual([
      { type: "attackMove", unitIds: [51, 52], x: 11, y: 57 },
    ]);
  });

  it("sends nothing when every spare unit is already at the attack target", () => {
    const arrived = spare.map((u) => ({ ...u, x: 12, y: 56 }));
    expect(launched(arrived, firstWaveTick, ALL_WAVES_SENT)).toEqual([]);
  });
});
