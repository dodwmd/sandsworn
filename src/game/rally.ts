import { LOCAL_PLAYER } from "../shared/localPlayer";
import type { RallyCell } from "../render/rallyLayer";
import { ownerFromWire, type SnapshotMessage } from "./protocol";

type RallyColumns = Pick<SnapshotMessage["entities"], "rallyX" | "rallyY">;

export function rallyCellAt(columns: RallyColumns, row: number): RallyCell | undefined {
  const x = columns.rallyX[row];
  const y = columns.rallyY[row];
  return x === 0 || y === 0 ? undefined : { x: x - 1, y: y - 1 };
}

export function rallyCellsOf(snapshot: SnapshotMessage, selected: readonly number[]): RallyCell[] {
  const { entities } = snapshot;
  const cells: RallyCell[] = [];
  for (const id of selected) {
    const row = entities.id.indexOf(id);
    if (row < 0 || ownerFromWire(entities.owner[row]) !== LOCAL_PLAYER) continue;
    const cell = rallyCellAt(entities, row);
    if (cell) cells.push(cell);
  }
  return cells;
}
