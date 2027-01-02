import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import type { HudRepair, SnapshotMessage } from "../../src/game/protocol";
import { structurePanelView } from "../../src/game/structureSelection";
import { createDefLookup, EntityKind } from "../../src/sim/defs";
import { SelectionStore } from "../../src/ui/selectionStore";
import { requireFaction } from "./support/shippedData";
import { defIndexOf } from "./support/defIndex";
import { EMPTY_HUD, snapshotOfRows } from "./support/snapshotFixtures";

const data = loadGameData(rawGameContent);
const context = {
  defs: createDefLookup(data),
  faction: requireFaction(data, "meridian"),
  queueLimit: 5,
};
const POWER = defIndexOf(data, "power");
const POWER_HP = context.defs.structureAt(POWER)?.hp ?? 0;
const ID = 30;

function viewOf(hp: number, repairs: readonly HudRepair[]): string | undefined {
  const snapshot: SnapshotMessage = {
    ...snapshotOfRows(1, [{ id: ID, x: 5, y: 5, def: POWER, kind: EntityKind.structure, hp }]),
    hud: { ...EMPTY_HUD, repairs },
  };
  const selection = new SelectionStore();
  selection.setStructure(ID);
  return structurePanelView(snapshot, selection, context, 50)?.repair;
}

describe("the structure panel repair state", () => {
  it("is off for a damaged structure nobody is repairing", () => {
    expect(viewOf(POWER_HP - 1, [])).toBe("off");
  });

  it("is on while a repair runs and paused when it is waiting for glint", () => {
    expect(viewOf(POWER_HP - 1, [{ structure: ID, paused: false }])).toBe("on");
    expect(viewOf(POWER_HP - 1, [{ structure: ID, paused: true }])).toBe("paused");
  });

  it("is full at full hp", () => {
    expect(viewOf(POWER_HP, [])).toBe("full");
  });

  it("ignores another structure's repair", () => {
    expect(viewOf(POWER_HP - 1, [{ structure: ID + 1, paused: false }])).toBe("off");
  });
});
