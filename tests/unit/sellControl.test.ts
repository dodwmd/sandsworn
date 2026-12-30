import { describe, expect, it, vi } from "vitest";
import { sellSelected } from "../../src/game/sellControl";
import { EntityKind } from "../../src/sim/defs";
import { SelectionStore } from "../../src/ui/selectionStore";
import { snapshotOfRows, type Row } from "./support/snapshotFixtures";

const own = (id: number, x: number): Row => ({ id, x, y: 5, owner: 0, kind: EntityKind.structure });

function sellWith(rows: Row[]): { submit: ReturnType<typeof vi.fn>; selection: SelectionStore } {
  const submit = vi.fn();
  const selection = new SelectionStore();
  selection.setStructure(30);
  const snapshot = snapshotOfRows(1, rows);
  sellSelected({ selection, latest: () => snapshot, submit });
  return { submit, selection };
}

describe("sellSelected", () => {
  it("sends the sale and clears the selection at once", () => {
    const { submit, selection } = sellWith([own(30, 5), own(31, 20)]);
    expect(submit).toHaveBeenCalledWith([{ type: "sell", structureId: 30 }]);
    expect(selection.structure).toBeUndefined();
  });

  it("sends nothing and keeps the selection for the seat's last structure", () => {
    const { submit, selection } = sellWith([own(30, 5)]);
    expect(submit).not.toHaveBeenCalled();
    expect(selection.structure).toBe(30);
  });
});
