import type { SelectionStore } from "../ui/selectionStore";
import type { GameCommand, SnapshotMessage } from "./protocol";
import { selectedStructureId } from "./structureSelection";

export interface ClearRallyPorts {
  readonly selection: SelectionStore;
  readonly latest: () => SnapshotMessage | undefined;
  readonly submit: (commands: readonly GameCommand[]) => void;
}

export function rallyCommand(producerId: number, cell: { x: number; y: number }): GameCommand {
  return { type: "setRally", producerId, x: cell.x, y: cell.y };
}

export function clearSelectedRally({ selection, latest, submit }: ClearRallyPorts): void {
  const snapshot = latest();
  const producerId = snapshot && selectedStructureId(snapshot, selection);
  if (producerId !== undefined) submit([{ type: "clearRally", producerId }]);
}
