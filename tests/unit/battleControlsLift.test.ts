// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { EntityKind } from "../../src/sim/defs";
import { NOT_CARRIABLE_NOTICE } from "../../src/ui/liftInput";
import { mouse } from "../ui/support/pointerFixture";
import { defIndexOf } from "./support/defIndex";
import type { Row } from "./support/snapshotFixtures";
import {
  battle,
  commandsPosted,
  data,
  deliverMore,
  harness,
  HARVESTER,
  OWN,
  pixelOf,
  startBattleFixture,
  unitRow,
} from "./support/battleFixture";

startBattleFixture();

const LIFTER_ID = 40;
const CARGO_ID = 41;
const LIFTER_AT = { x: 52.5, z: 50.5 };
const lifter = defIndexOf(data, "lifter");
const panel = (): string => battle.root.querySelector(".ui-selection")?.textContent ?? "";
const noticeElement = (): HTMLElement | null => battle.root.querySelector(".ui-order-notice");
const notice = (): string =>
  (noticeElement()?.hidden === false ? noticeElement()?.textContent : "") ?? "";

const lifterRow = (): Row => ({
  id: LIFTER_ID,
  x: LIFTER_AT.x,
  y: LIFTER_AT.z,
  owner: OWN,
  def: lifter,
  kind: EntityKind.unit,
});

const cargoRow = (): Row => ({
  id: CARGO_ID,
  x: LIFTER_AT.x,
  y: LIFTER_AT.z,
  owner: OWN,
  def: HARVESTER,
  kind: EntityKind.unit,
  carriedBy: LIFTER_ID,
});

function selectLifter(rows: Row[]): void {
  deliverMore(rows);
  const at = pixelOf(LIFTER_AT.x, LIFTER_AT.z);
  mouse(battle.canvas, "mousedown", at);
  mouse(window, "mouseup", at);
}

function rightClick(x: number, z: number, options: { metaKey?: boolean } = {}): void {
  mouse(battle.canvas, "contextmenu", pixelOf(x, z), { button: 2, ...options });
}

describe("lifter orders in the battle", () => {
  it("sends liftPickup for a right click on an own vehicle", () => {
    selectLifter([lifterRow(), unitRow(CARGO_ID, OWN, 44.5, 44.5)]);
    rightClick(44.5, 44.5);
    expect(commandsPosted()[0]).toEqual({
      type: "commands",
      cmds: [{ type: "liftPickup", lifterId: LIFTER_ID, targetId: CARGO_ID }],
    });
  });

  it("sends liftDrop for a right click on ground while carrying and shows the cargo", () => {
    selectLifter([lifterRow(), cargoRow()]);
    expect(panel()).toContain("Cargo 1 / 1");
    rightClick(40.5, 40.5);
    expect(commandsPosted()[0]).toEqual({
      type: "commands",
      cmds: [{ type: "liftDrop", lifterId: LIFTER_ID, x: 40, y: 40 }],
    });
  });

  it("shows an empty cargo while the lifter carries nothing", () => {
    selectLifter([lifterRow()]);
    expect(panel()).toContain("Cargo 0 / 1");
  });

  it("refuses an enemy vehicle with a notice and posts nothing", () => {
    selectLifter([lifterRow()]);
    rightClick(44.5, 52.5);
    expect(commandsPosted()).toEqual([]);
    expect(notice()).toBe(NOT_CARRIABLE_NOTICE);
  });

  it("moves an empty lifter to ground instead of sending a drop", () => {
    selectLifter([lifterRow()]);
    rightClick(40.5, 40.5);
    expect(commandsPosted()[0]).toEqual({
      type: "commands",
      cmds: [{ type: "move", unitIds: [LIFTER_ID], x: 40, y: 40 }],
    });
  });

  it("shows the notice element while refusing", () => {
    selectLifter([lifterRow()]);
    expect(noticeElement()?.hidden).toBe(true);
    rightClick(44.5, 52.5);
    expect(noticeElement()?.hidden).toBe(false);
  });

  it("hides the notice once three seconds of frames have passed", () => {
    let clock = 1_000_000;
    vi.spyOn(performance, "now").mockImplementation(() => clock);
    harness.frame();
    selectLifter([lifterRow()]);
    rightClick(44.5, 52.5);
    expect(noticeElement()?.hidden).toBe(false);
    for (let frame = 0; frame < 35; frame++) {
      clock += 100;
      harness.frame();
    }
    expect(noticeElement()?.hidden).toBe(true);
    vi.restoreAllMocks();
  });

  it("removes the notice element when the battle ends", () => {
    expect(noticeElement()).not.toBeNull();
    battle.host.end();
    expect(noticeElement()).toBeNull();
  });

  it("does not box select a carried unit", () => {
    deliverMore([lifterRow(), cargoRow()]);
    const [x0, y0] = pixelOf(LIFTER_AT.x - 3, LIFTER_AT.z - 3);
    const [x1, y1] = pixelOf(LIFTER_AT.x + 3, LIFTER_AT.z + 3);
    mouse(battle.canvas, "mousedown", [x0, y0]);
    mouse(window, "mouseup", [x1, y1]);
    rightClick(40.5, 40.5);
    const sent = commandsPosted().flatMap((m) => (m.type === "commands" ? m.cmds : []));
    expect(sent).toEqual([{ type: "liftDrop", lifterId: LIFTER_ID, x: 40, y: 40 }]);
  });

  it("moves instead of dropping while Meta is held", () => {
    selectLifter([lifterRow(), cargoRow()]);
    rightClick(40.5, 40.5, { metaKey: true });
    expect(commandsPosted()[0]).toEqual({
      type: "commands",
      cmds: [{ type: "move", unitIds: [LIFTER_ID], x: 40, y: 40 }],
    });
  });
});
