// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { EntityKind } from "../../src/sim/defs";
import { EMPTY_HUD, snapshotOfRows, type Row } from "./support/snapshotFixtures";
import { defIndexOf } from "./support/defIndex";
import {
  battle,
  commandsPosted,
  data,
  ENEMY,
  harness,
  OWN,
  startBattleFixture,
} from "./support/battleFixture";

startBattleFixture();

import { click } from "./support/structureHost";

const BARRACKS_ID = 40;
const ENEMY_BARRACKS_ID = 41;
const infantry = data.units.get("infantry");
const barracks = defIndexOf(data, "barracks");

function barracksRow(id: number, owner: number, x: number, y: number): Row {
  return { id, x, y, owner, def: barracks, kind: EntityKind.structure };
}

function deliverBarracks(): void {
  battle.transport.deliver({
    ...snapshotOfRows(2, [
      barracksRow(BARRACKS_ID, OWN, 40, 40),
      barracksRow(ENEMY_BARRACKS_ID, ENEMY, 60, 40),
    ]),
    hud: { ...EMPTY_HUD, supplies: 1000 },
  });
}

const panel = (): HTMLElement | null => battle.root.querySelector(".ui-structure");
const trainButton = (): HTMLButtonElement | null =>
  battle.root.querySelector<HTMLButtonElement>(".ui-structure-units button");

describe("queueing units by selecting the producer with the mouse", () => {
  it("lists the unit on a clicked own barracks and queues it through the worker", () => {
    deliverBarracks();
    click(41, 41);
    harness.frame();
    expect(panel()?.hidden).toBe(false);
    expect(trainButton()?.textContent).toContain(infantry?.name ?? "missing");
    trainButton()?.click();
    expect(commandsPosted().at(-1)).toEqual({
      type: "commands",
      cmds: [{ type: "queueUnit", player: 0, producerId: BARRACKS_ID, unitId: "infantry" }],
    });
  });

  it("shows no panel and no unit list for an enemy barracks", () => {
    deliverBarracks();
    click(61, 41);
    harness.frame();
    expect(panel()?.hidden).toBe(true);
  });

  it("offers nothing to queue once the barracks is deselected", () => {
    deliverBarracks();
    click(41, 41);
    click(30, 30);
    harness.frame();
    expect(panel()?.hidden).toBe(true);
  });
});
