import { describe, expect, it, vi } from "vitest";
import { clearSelectedRally, rallyCommand } from "../../src/game/rallyControl";
import { EntityKind } from "../../src/sim/defs";
import { SelectionStore } from "../../src/ui/selectionStore";
import { snapshotOfRows, type Row } from "./support/snapshotFixtures";

const own = (id: number): Row => ({ id, x: 5, y: 5, owner: 0, kind: EntityKind.structure });
const enemy = (id: number): Row => ({ id, x: 9, y: 5, owner: 1, kind: EntityKind.structure });

function clearWith(rows: Row[], select: (store: SelectionStore) => void): ReturnType<typeof vi.fn> {
  const submit = vi.fn();
  const selection = new SelectionStore();
  select(selection);
  const snapshot = snapshotOfRows(1, rows);
  clearSelectedRally({ selection, latest: () => snapshot, submit });
  return submit;
}

describe("rallyCommand", () => {
  it("names the producer and the cell", () => {
    expect(rallyCommand(30, { x: 4, y: 6 })).toEqual({
      type: "setRally",
      producerId: 30,
      x: 4,
      y: 6,
    });
  });
});

describe("clearSelectedRally", () => {
  it("clears the rally of the selected own structure", () => {
    const submit = clearWith([own(30)], (store) => {
      store.setStructure(30);
    });
    expect(submit).toHaveBeenCalledExactlyOnceWith([{ type: "clearRally", producerId: 30 }]);
  });

  it("sends nothing for an enemy structure or a unit selection", () => {
    const enemySubmit = clearWith([enemy(31)], (store) => {
      store.setStructure(31);
    });
    const unitSubmit = clearWith([own(30)], (store) => {
      store.set([30]);
    });
    expect(enemySubmit).not.toHaveBeenCalled();
    expect(unitSubmit).not.toHaveBeenCalled();
  });
});
