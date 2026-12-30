// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import type { SnapshotMessage } from "../../src/game/protocol";
import { mouse, press } from "../ui/support/pointerFixture";
import {
  battle,
  commandsPosted,
  deliverMore,
  harness,
  OWN,
  OWN_TANK,
  pixelOf,
  startBattleFixture,
  structureRow,
  unitRow,
} from "./support/battleFixture";
import { snapshotOfRows } from "./support/snapshotFixtures";
import {
  click,
  enemyYard,
  frame,
  ownYard,
  panel,
  rings,
  selectOwnYard,
  spare,
  YARD_ID,
} from "./support/structureHost";

startBattleFixture();

describe("a selection never turns into a structure by itself", () => {
  const died = (id: number): object => ({ type: "unitDied", id, owner: OWN, x: 48, y: 48 });
  const reusedAsYard = (tick: number, events: object[] = []): SnapshotMessage => ({
    ...snapshotOfRows(tick, [structureRow(OWN_TANK, OWN, 40, 40), spare(), enemyYard()]),
    events: events as never,
  });

  it("does not sell a yard that took the id of a selected tank that died", () => {
    deliverMore([spare()]);
    click(48.5, 48.5);
    battle.transport.deliver(reusedAsYard(3, [died(OWN_TANK)]));
    harness.frame();
    expect(panel()?.hidden).toBe(true);
    expect(rings()?.thinInstanceCount).toBe(0);
    press("Delete");
    expect(commandsPosted()).toEqual([]);
  });

  it("does the same when the tank vanished in one snapshot and the id came back in the next", () => {
    deliverMore([spare()]);
    click(48.5, 48.5);
    battle.transport.deliver(snapshotOfRows(3, [spare()]));
    battle.transport.deliver(reusedAsYard(4));
    harness.frame();
    expect(panel()?.hidden).toBe(true);
    press("Delete");
    expect(commandsPosted()).toEqual([]);
  });

  it("offers no sale even if a unit selection meets an own structure under the same id", () => {
    deliverMore([spare()]);
    click(48.5, 48.5);
    battle.transport.deliver(reusedAsYard(3));
    harness.frame();
    expect(panel()?.hidden).toBe(true);
    press("Delete");
    expect(commandsPosted()).toEqual([]);
  });

  it("keeps a selected structure across a later snapshot that does not mention it", () => {
    selectOwnYard();
    battle.transport.deliver(snapshotOfRows(3, [ownYard(), spare(), enemyYard()]));
    harness.frame();
    expect(panel()?.hidden).toBe(false);
    expect(frame()?.isVisible).toBe(true);
  });
});

describe("a structure selection is its own kind of selection", () => {
  const stillTheYard = (): void => {
    expect(panel()?.hidden).toBe(false);
    expect(frame()?.isVisible).toBe(true);
    expect(rings()?.thinInstanceCount).toBe(0);
  };
  const withUnits = (): void => {
    deliverMore([ownYard(), spare(), enemyYard(), unitRow(OWN_TANK, OWN, 48.5, 48.5)]);
    click(41.5, 41.5);
    harness.frame();
  };

  it("keeps the structure on a shift-click or ctrl-click on bare ground", () => {
    withUnits();
    click(30.5, 30.5, { shiftKey: true });
    harness.frame();
    stillTheYard();
    click(30.5, 30.5, { ctrlKey: true });
    harness.frame();
    stillTheYard();
  });

  it("is replaced by a shift-click on a unit, with a ring on the unit only", () => {
    withUnits();
    click(48.5, 48.5, { shiftKey: true });
    harness.frame();
    expect(panel()?.hidden).toBe(true);
    expect(frame()?.isVisible).toBe(false);
    expect(rings()?.thinInstanceCount).toBe(1);
  });

  it("keeps the structure on a shift or ctrl double click on bare ground", () => {
    withUnits();
    click(30.5, 30.5, { shiftKey: true, detail: 2 });
    click(30.5, 30.5, { ctrlKey: true, detail: 2 });
    harness.frame();
    stillTheYard();
  });

  it("keeps the structure when it is double clicked", () => {
    withUnits();
    click(41.5, 41.5, { detail: 2 });
    harness.frame();
    stillTheYard();
  });

  it("posts only a rally for a right click and no order for X, hold or attack-move", () => {
    withUnits();
    mouse(battle.canvas, "contextmenu", pixelOf(30.5, 30.5), { button: 2 });
    press("KeyX");
    press("KeyH");
    press("KeyF");
    expect(commandsPosted()).toEqual([
      { type: "commands", cmds: [{ type: "setRally", producerId: YARD_ID, x: 30, y: 30 }] },
    ]);
    stillTheYard();
  });

  it("stores nothing in a control group", () => {
    withUnits();
    press("Digit4", { ctrlKey: true });
    click(48.5, 48.5);
    press("Digit4", { shiftKey: true });
    harness.frame();
    expect(panel()?.hidden).toBe(true);
    expect(rings()?.thinInstanceCount).toBe(1);
  });
});
