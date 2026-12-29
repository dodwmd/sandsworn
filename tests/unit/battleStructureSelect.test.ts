// @vitest-environment happy-dom
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { describe, expect, it } from "vitest";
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

function selectOwnYard(): void {
  deliverMore([ownYard(), enemyYard()]);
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

  it("shows why a refused sale was refused and keeps the selection", () => {
    selectOwnYard();
    press("Delete");
    const refused = {
      ...snapshotOfRows(3, [ownYard(), unitRow(OWN_TANK, OWN, 48.5, 48.5)]),
      events: [{ type: "commandRejected", player: OWN, reason: "lastStructure" }],
    };
    battle.transport.deliver(refused);
    expect(battle.root.textContent).toContain("Keep at least one structure");
    expect(panel()?.hidden).toBe(false);
  });
});
