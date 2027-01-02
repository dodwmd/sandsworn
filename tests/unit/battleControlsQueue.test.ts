// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { EntityKind } from "../../src/sim/defs";
import { QUEUE_SKIPPED_NOTICE } from "../../src/ui/commands";
import { mouse } from "../ui/support/pointerFixture";
import { defIndexOf } from "./support/defIndex";
import type { Row } from "./support/snapshotFixtures";
import {
  battle,
  commandsPosted,
  data,
  deliverMore,
  HARVESTER,
  OWN,
  OWN_TANK,
  pixelOf,
  startBattleFixture,
} from "./support/battleFixture";

startBattleFixture();

const HARVESTER_ID = 31;
const LIFTER_ID = 40;
const CARGO_ID = 41;
const TANK_AT = { x: 48.5, z: 48.5 };
const OTHER_AT = { x: 40.5, z: 40.5 };
const GROUND = { x: 36.5, z: 36.5 };
const lifter = defIndexOf(data, "lifter");
const noticeElement = (): HTMLElement | null => battle.root.querySelector(".ui-order-notice");
const notice = (): string =>
  (noticeElement()?.hidden === false ? noticeElement()?.textContent : "") ?? "";

const unit = (id: number, def: number, at: { x: number; z: number }, carriedBy?: number): Row => ({
  id,
  x: at.x,
  y: at.z,
  owner: OWN,
  def,
  kind: EntityKind.unit,
  ...(carriedBy === undefined ? {} : { carriedBy }),
});

function click(at: { x: number; z: number }, shiftKey: boolean): void {
  const pixel = pixelOf(at.x, at.z);
  mouse(battle.canvas, "mousedown", pixel);
  mouse(window, "mouseup", pixel, { shiftKey });
}

function selectTankAnd(rows: Row[], other: { x: number; z: number }): void {
  deliverMore(rows);
  click(TANK_AT, false);
  click(other, true);
}

function shiftRightClick(at: { x: number; z: number }): void {
  mouse(battle.canvas, "contextmenu", pixelOf(at.x, at.z), { button: 2, shiftKey: true });
}

describe("a queued order that leaves units out, in the battle", () => {
  it("shows the notice and queues the move for the tank alone when a harvester is selected", () => {
    selectTankAnd([unit(HARVESTER_ID, HARVESTER, OTHER_AT)], OTHER_AT);
    shiftRightClick(GROUND);
    expect(notice()).toBe(QUEUE_SKIPPED_NOTICE);
    expect(commandsPosted()[0]).toEqual({
      type: "commands",
      cmds: [{ type: "move", unitIds: [OWN_TANK], x: 36, y: 36, queued: true }],
    });
  });

  it("leaves a loaded lifter out of a queued order the same way", () => {
    const rows = [
      unit(LIFTER_ID, lifter, OTHER_AT),
      unit(CARGO_ID, HARVESTER, OTHER_AT, LIFTER_ID),
    ];
    selectTankAnd(rows, OTHER_AT);
    shiftRightClick(GROUND);
    expect(notice()).toBe(QUEUE_SKIPPED_NOTICE);
    expect(commandsPosted()[0]).toEqual({
      type: "commands",
      cmds: [{ type: "move", unitIds: [OWN_TANK], x: 36, y: 36, queued: true }],
    });
  });

  it("queues for an empty lifter with the tank and stays quiet", () => {
    selectTankAnd([unit(LIFTER_ID, lifter, OTHER_AT)], OTHER_AT);
    shiftRightClick(GROUND);
    expect(notice()).toBe("");
    expect(commandsPosted()[0]).toEqual({
      type: "commands",
      cmds: [{ type: "move", unitIds: [OWN_TANK, LIFTER_ID], x: 36, y: 36, queued: true }],
    });
  });
});
