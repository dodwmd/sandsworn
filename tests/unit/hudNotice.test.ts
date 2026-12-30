import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { createHudNotice } from "../../src/game/hudNotice";
import { MINING_HINT } from "../../src/game/miningNotice";
import type { SnapshotMessage } from "../../src/game/protocol";
import { NOTICE_TICKS } from "../../src/game/rejectNotice";
import { createUnitDefLookup } from "../../src/game/unitDefLookup";
import { createDefLookup } from "../../src/sim/defs";
import { snapshotOfRows } from "./support/snapshotFixtures";

const data = loadGameData(rawGameContent);
const PLAYER = 0;
const harvester = {
  id: 7,
  x: 1,
  y: 1,
  owner: PLAYER,
  def: createDefLookup(data).unit("harvester")?.index ?? -1,
};

function snapshotAt(
  tick: number,
  rows = [harvester],
  events: SnapshotMessage["events"] = [],
): SnapshotMessage {
  return { ...snapshotOfRows(tick, rows), events };
}

describe("the HUD notice line", () => {
  it("guides the player to glint until a harvest order, with a refusal on top for its few seconds", () => {
    const notice = createHudNotice(PLAYER, createUnitDefLookup(data));
    expect(notice.observe(snapshotAt(1))).toBe(MINING_HINT);
    const refusal = [{ type: "commandRejected", reason: "noRefinery", player: PLAYER }];
    expect(notice.observe(snapshotAt(2, [harvester], refusal))).toBe("You have no refinery");
    expect(notice.observe(snapshotAt(3))).toBe("You have no refinery");
    expect(notice.observe(snapshotAt(2 + NOTICE_TICKS))).toBe(MINING_HINT);
  });

  it("stays empty when the player has only a non-harvester unit", () => {
    const tank = { ...harvester, def: createDefLookup(data).unit("trooper")?.index ?? -1 };
    const notice = createHudNotice(PLAYER, createUnitDefLookup(data));
    expect(notice.observe(snapshotAt(1, [tank]))).toBe("");
  });
});
