import { describe, expect, it } from "vitest";
import {
  createMiningNotice,
  DELIVERY_NOTICE_TICKS,
  DELIVERY_TEXT,
  MINING_HINT,
} from "../../src/game/miningNotice";
import type { SnapshotMessage } from "../../src/game/protocol";
import { HarvestState } from "../../src/sim/harvestState";
import { snapshotOfRows, type Row } from "./support/snapshotFixtures";

const PLAYER = 0;
const ENEMY = 1;
const HARVESTER_DEF = 3;
const TANK_DEF = 4;
const isHarvester = (def: number): boolean => def === HARVESTER_DEF;

const own = (id: number, state: number = HarvestState.Idle): Row => ({
  id,
  x: 1,
  y: 1,
  owner: PLAYER,
  def: HARVESTER_DEF,
  state,
});

function snapshotAt(
  tick: number,
  rows: readonly Row[],
  events: SnapshotMessage["events"] = [],
): SnapshotMessage {
  return { ...snapshotOfRows(tick, rows), events };
}

const delivered = (id: number): SnapshotMessage["events"] => [
  { type: "harvesterDelivered", id, x: 1, y: 1 },
];

describe("the mining hint", () => {
  it("shows while the player has a harvester that has not been put to work", () => {
    const notice = createMiningNotice(PLAYER, isHarvester);
    expect(notice.observe(snapshotAt(1, [own(7), own(8)]))).toBe(MINING_HINT);
    expect(notice.observe(snapshotAt(500, [own(7), own(8)]))).toBe(MINING_HINT);
  });

  it("is empty without an own harvester", () => {
    const notice = createMiningNotice(PLAYER, isHarvester);
    const others: Row[] = [
      { id: 2, x: 1, y: 1, owner: PLAYER, def: TANK_DEF },
      { id: 3, x: 1, y: 1, owner: ENEMY, def: HARVESTER_DEF },
    ];
    expect(notice.observe(snapshotAt(1, others))).toBe("");
  });

  it("disappears when a harvest order puts a harvester to work and stays gone", () => {
    const notice = createMiningNotice(PLAYER, isHarvester);
    expect(notice.observe(snapshotAt(1, [own(7), own(8)]))).toBe(MINING_HINT);
    expect(notice.observe(snapshotAt(2, [own(7, HarvestState.ToGlint), own(8)]))).toBe("");
    expect(notice.observe(snapshotAt(3, [own(7), own(8)]))).toBe("");
  });

  it("does not disappear for a move order, which leaves the harvester idle", () => {
    const notice = createMiningNotice(PLAYER, isHarvester);
    const moving: Row = { ...own(7), order: 1 };
    expect(notice.observe(snapshotAt(1, [moving]))).toBe(MINING_HINT);
  });

  it("does not count the enemy's working harvesters", () => {
    const notice = createMiningNotice(PLAYER, isHarvester);
    const enemyAtWork: Row = { ...own(9, HarvestState.Mining), owner: ENEMY };
    expect(notice.observe(snapshotAt(1, [own(7), enemyAtWork]))).toBe(MINING_HINT);
  });
});

describe("the replacement harvester notice", () => {
  it("announces an own harvester set down and fades after its time", () => {
    const notice = createMiningNotice(PLAYER, isHarvester);
    notice.observe(snapshotAt(1, [own(7, HarvestState.Mining)]));
    expect(notice.observe(snapshotAt(2, [], []))).toBe("");
    expect(notice.observe(snapshotAt(100, [own(12)], delivered(12)))).toBe(DELIVERY_TEXT);
    expect(notice.observe(snapshotAt(100 + DELIVERY_NOTICE_TICKS - 1, [own(12)]))).toBe(
      DELIVERY_TEXT,
    );
    expect(notice.observe(snapshotAt(100 + DELIVERY_NOTICE_TICKS, [own(12)]))).toBe("");
  });

  it("ends as soon as the delivered harvester is put to work", () => {
    const notice = createMiningNotice(PLAYER, isHarvester);
    notice.observe(snapshotAt(100, [own(12)], delivered(12)));
    expect(notice.observe(snapshotAt(101, [own(12, HarvestState.ToGlint)]))).toBe("");
  });

  it("ignores a harvester delivered to the enemy", () => {
    const notice = createMiningNotice(PLAYER, isHarvester);
    const enemyOne: Row = { ...own(12), owner: ENEMY };
    notice.observe(snapshotAt(1, [own(7, HarvestState.Mining)]));
    expect(notice.observe(snapshotAt(100, [enemyOne], delivered(12)))).toBe("");
  });
});
