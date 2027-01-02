// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi, type Mock } from "vitest";
import type { StructurePorts } from "../../src/game/structurePorts";
import { bindRepairKeys, repairSelected } from "../../src/game/repairControl";
import { EntityKind } from "../../src/sim/defs";
import { REPAIR_KEY } from "../../src/ui/bindings";
import { SelectionStore } from "../../src/ui/selectionStore";
import { snapshotOfRows, type Row } from "./support/snapshotFixtures";

const own = (id: number, x: number): Row => ({ id, x, y: 5, owner: 0, kind: EntityKind.structure });
const enemy = (id: number): Row => ({ id, x: 40, y: 5, owner: 1, kind: EntityKind.structure });

function ports(rows: Row[], structure?: number): StructurePorts & { submit: Mock } {
  const selection = new SelectionStore();
  if (structure !== undefined) selection.setStructure(structure);
  const snapshot = snapshotOfRows(1, rows);
  return { submit: vi.fn(), selection, latest: () => snapshot };
}

const disposers: (() => void)[] = [];
afterEach(() => {
  disposers.splice(0).forEach((dispose) => {
    dispose();
  });
});

const press = (code: string): void => {
  window.dispatchEvent(new KeyboardEvent("keydown", { code }));
};

describe("repairSelected", () => {
  it("toggles repair on the selected own structure and keeps the selection", () => {
    const rig = ports([own(30, 5), own(31, 20)], 30);
    repairSelected(rig);
    expect(rig.submit).toHaveBeenCalledWith([{ type: "repair", structureId: 30 }]);
    expect(rig.selection.structure).toBe(30);
  });

  it("sends nothing without an own structure selected", () => {
    const none = ports([own(30, 5)]);
    repairSelected(none);
    const theirs = ports([own(30, 5), enemy(31)], 31);
    repairSelected(theirs);
    expect(none.submit).not.toHaveBeenCalled();
    expect(theirs.submit).not.toHaveBeenCalled();
  });
});

describe("bindRepairKeys", () => {
  it("repairs on the repair key", () => {
    const rig = ports([own(30, 5)], 30);
    disposers.push(bindRepairKeys(rig, () => false));
    press(REPAIR_KEY);
    expect(rig.submit).toHaveBeenCalledTimes(1);
  });

  it("does nothing on another key or while the help overlay is open", () => {
    const rig = ports([own(30, 5)], 30);
    let open = false;
    disposers.push(bindRepairKeys(rig, () => open));
    press("KeyZ");
    open = true;
    press(REPAIR_KEY);
    expect(rig.submit).not.toHaveBeenCalled();
  });
});
