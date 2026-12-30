// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { EntityKind } from "../../src/sim/defs";
import { mouse } from "../ui/support/pointerFixture";
import {
  battle,
  commandsPosted,
  data,
  deliverMore,
  harness,
  OWN,
  pixelOf,
  startBattleFixture,
} from "./support/battleFixture";
import { defIndexOf } from "./support/defIndex";
import { click, panel } from "./support/structureHost";

startBattleFixture();

const BARRACKS_ID = 36;

function selectOwnBarracks(): void {
  deliverMore([
    {
      id: BARRACKS_ID,
      x: 40,
      y: 40,
      owner: OWN,
      def: defIndexOf(data, "barracks"),
      kind: EntityKind.structure,
    },
  ]);
  click(41.5, 41.5);
  harness.frame();
}

describe("right click with a producer structure selected", () => {
  it("posts exactly one setRally and no unit order", () => {
    selectOwnBarracks();
    expect(panel()?.textContent).toContain("No rally");
    mouse(battle.canvas, "contextmenu", pixelOf(30.5, 30.5), { button: 2 });
    expect(commandsPosted()).toEqual([
      { type: "commands", cmds: [{ type: "setRally", producerId: BARRACKS_ID, x: 30, y: 30 }] },
    ]);
  });
});
