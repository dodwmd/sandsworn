// @vitest-environment happy-dom
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { describe, expect, it } from "vitest";
import type { SnapshotMessage } from "../../src/game/protocol";
import { snapshotOfRows, type Row } from "./support/snapshotFixtures";
import { mouse, press, typeKey } from "../ui/support/pointerFixture";
import {
  battle,
  commandsPosted,
  data,
  deliverMore,
  ENEMY,
  FAR_TANK,
  harness,
  OWN,
  OWN_TANK,
  pixelOf,
  startBattleFixture,
  structureRow,
  unitRow,
} from "./support/battleFixture";

startBattleFixture();

const YARD_ID = 33;
const ENEMY_YARD_ID = 34;
const yard = data.structures.get("yard");
if (!yard) throw new Error("shipped data lacks the yard");
const REFUND = Math.floor(yard.cost / 2);

const ownYard = (): Row => structureRow(YARD_ID, OWN, 40, 40);
const enemyYard = (): Row => structureRow(ENEMY_YARD_ID, ENEMY, 60, 40);

function click(
  x: number,
  z: number,
  modifiers: { shiftKey?: boolean; ctrlKey?: boolean } = {},
): void {
  const at = pixelOf(x, z);
  mouse(battle.canvas, "mousedown", at);
  mouse(window, "mouseup", at, modifiers);
}

function boxSelect(from: [number, number], to: [number, number]): void {
  mouse(battle.canvas, "mousedown", pixelOf(...from));
  mouse(window, "mouseup", pixelOf(...to));
}

const panel = (): HTMLElement | null => battle.root.querySelector(".ui-structure");
const sellButton = (): HTMLButtonElement | null =>
  battle.root.querySelector<HTMLButtonElement>(".ui-structure button");
const frame = (): Mesh | null =>
  harness.engine.scenes[0].getMeshByName("structure-selection") as Mesh | null;
const rings = (): Mesh | null =>
  harness.engine.scenes[0].getMeshByName("selection-rings") as Mesh | null;

const SPARE_ID = 35;
const spare = (): Row => structureRow(SPARE_ID, OWN, 30, 45);

function selectOwnYard(): void {
  deliverMore([ownYard(), spare(), enemyYard()]);
  click(41.5, 41.5);
  harness.frame();
}

describe("selecting your own structure", () => {
  it("shows its name, health and sell refund, and frames the footprint", () => {
    selectOwnYard();
    expect(panel()?.hidden).toBe(false);
    expect(panel()?.textContent).toContain(yard.name);
    expect(panel()?.textContent).toContain(`Health 1 / ${String(yard.hp)}`);
    expect(sellButton()?.textContent).toBe(`Sell: +${String(REFUND)} glint`);
    expect(frame()?.isVisible).toBe(true);
    expect(rings()?.thinInstanceCount).toBe(0);
  });

  it("does not select an enemy structure", () => {
    deliverMore([ownYard(), enemyYard()]);
    click(61.5, 41.5);
    harness.frame();
    expect(panel()?.hidden).toBe(true);
    expect(frame()?.isVisible).toBe(false);
  });

  it("holds no selection after clicking an enemy structure, even when its id turns own", () => {
    deliverMore([ownYard(), enemyYard()]);
    click(61.5, 41.5);
    battle.transport.deliver(
      snapshotOfRows(3, [ownYard(), structureRow(ENEMY_YARD_ID, OWN, 60, 40)]),
    );
    harness.frame();
    expect(panel()?.hidden).toBe(true);
    press("Delete");
    expect(commandsPosted()).toEqual([]);
  });

  it("is replaced by a unit click, and a box select picks units only", () => {
    selectOwnYard();
    boxSelect([38, 38], [56, 51]);
    harness.frame();
    expect(panel()?.hidden).toBe(true);
    expect(frame()?.isVisible).toBe(false);
    expect(rings()?.thinInstanceCount).toBe(2);
  });

  it("is dropped by a click on bare ground", () => {
    selectOwnYard();
    click(30.5, 30.5);
    harness.frame();
    expect(panel()?.hidden).toBe(true);
  });

  it("leaves unit selection working", () => {
    deliverMore([ownYard()]);
    click(48.5, 48.5);
    click(52.5, 44.5, { shiftKey: true });
    harness.frame();
    expect(rings()?.thinInstanceCount).toBe(2);
    expect(panel()?.hidden).toBe(true);
  });

  it("does not turn right clicks or X into orders", () => {
    selectOwnYard();
    mouse(battle.canvas, "contextmenu", pixelOf(30.5, 30.5), { button: 2 });
    press("KeyX");
    expect(commandsPosted()).toEqual([]);
    expect(panel()?.hidden).toBe(false);
  });

  it("vanishes from the panel when the structure is gone", () => {
    selectOwnYard();
    battle.transport.deliver(
      snapshotOfRows(3, [unitRow(OWN_TANK, OWN, 48.5, 48.5), unitRow(FAR_TANK, OWN, 52.5, 44.5)]),
    );
    harness.frame();
    expect(panel()?.hidden).toBe(true);
    expect(frame()?.isVisible).toBe(false);
  });
});

describe("selling the selected structure", () => {
  const sellCommand = {
    type: "commands",
    cmds: [{ type: "sell", structureId: YARD_ID }],
  };

  it("sends sell when the button is clicked", () => {
    selectOwnYard();
    sellButton()?.click();
    expect(commandsPosted()).toEqual([sellCommand]);
  });

  it("sends sell on the Delete key", () => {
    selectOwnYard();
    press("Delete");
    expect(commandsPosted()).toEqual([sellCommand]);
  });

  it("sends nothing on Delete while the help overlay is open", () => {
    selectOwnYard();
    typeKey("h", "KeyH");
    press("Delete");
    expect(commandsPosted()).toEqual([]);
  });

  it("sends nothing on Delete with no structure selected", () => {
    deliverMore([ownYard()]);
    click(48.5, 48.5);
    press("Delete");
    expect(commandsPosted()).toEqual([]);
  });

  it("sends sell on the Backspace key too", () => {
    selectOwnYard();
    press("Backspace");
    expect(commandsPosted()).toEqual([sellCommand]);
  });

  it("clears the selection when the sale is sent, so a second Delete sells nothing", () => {
    selectOwnYard();
    press("Delete");
    press("Delete");
    expect(commandsPosted()).toEqual([sellCommand]);
    expect(panel()?.hidden).toBe(true);
  });

  it("offers a disabled button with the reason for the seat's last structure", () => {
    deliverMore([ownYard(), enemyYard()]);
    click(41.5, 41.5);
    expect(sellButton()?.disabled).toBe(true);
    expect(sellButton()?.textContent).toBe("Keep at least one structure");
    press("Delete");
    expect(commandsPosted()).toEqual([]);
    expect(panel()?.hidden).toBe(false);
  });

  it("does not sell a new building that reuses the sold id in the next snapshot", () => {
    selectOwnYard();
    press("Delete");
    const sold = {
      type: "structureSold",
      id: YARD_ID,
      owner: OWN,
      x: 40,
      y: 40,
      w: 3,
      h: 3,
      refund: 1,
    };
    battle.transport.deliver({
      ...snapshotOfRows(3, [structureRow(YARD_ID, OWN, 20, 20), spare()]),
      events: [sold],
    });
    expect(panel()?.hidden).toBe(true);
    press("Delete");
    expect(commandsPosted()).toEqual([sellCommand]);
  });

  it("drops the selection when the sold id is reused by an own unit", () => {
    selectOwnYard();
    battle.transport.deliver({
      ...snapshotOfRows(3, [unitRow(YARD_ID, OWN, 20, 20), spare()]),
      events: [
        { type: "structureSold", id: YARD_ID, owner: OWN, x: 40, y: 40, w: 3, h: 3, refund: 1 },
      ],
    });
    harness.frame();
    expect(panel()?.hidden).toBe(true);
    expect(rings()?.thinInstanceCount).toBe(0);
  });

  it("judges two snapshots that arrive between frames one by one", () => {
    selectOwnYard();
    battle.transport.deliver({
      ...snapshotOfRows(3, [unitRow(YARD_ID, OWN, 20, 20), spare()]),
      events: [
        { type: "structureSold", id: YARD_ID, owner: OWN, x: 40, y: 40, w: 3, h: 3, refund: 1 },
      ],
    });
    battle.transport.deliver(snapshotOfRows(4, [structureRow(YARD_ID, OWN, 20, 20), spare()]));
    harness.frame();
    expect(panel()?.hidden).toBe(true);
    expect(frame()?.isVisible).toBe(false);
  });

  it("stops answering sell keys and the sell button after the battle ends", () => {
    selectOwnYard();
    const kept = sellButton();
    battle.host.end();
    press("Delete");
    kept?.click();
    expect(commandsPosted()).toEqual([]);
  });
});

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
