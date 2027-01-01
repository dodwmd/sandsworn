// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { mouse } from "../ui/support/pointerFixture";
import {
  battle,
  commandsPosted,
  data,
  deliverMore,
  OWN,
  pixelOf,
  rightClickAt,
  startBattleFixture,
  structureRow,
} from "./support/battleFixture";
import { defIndexOf } from "./support/defIndex";

const BARRACKS_ID = 33;
const barracks = { ...structureRow(BARRACKS_ID, OWN, 40, 40), def: defIndexOf(data, "barracks") };

startBattleFixture();

describe("a selected own structure across snapshots", () => {
  it("stays selected, so a right click still sets its rally", () => {
    deliverMore([barracks]);
    const at = pixelOf(41, 41);
    mouse(battle.canvas, "mousedown", at);
    mouse(window, "mouseup", at);
    deliverMore([barracks]);
    deliverMore([barracks]);
    rightClickAt(46.5, 40.5);
    expect(commandsPosted()).toEqual([
      { type: "commands", cmds: [{ type: "setRally", producerId: BARRACKS_ID, x: 46, y: 40 }] },
    ]);
  });
});
