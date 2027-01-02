import type { SelectionStore } from "../ui/selectionStore";
import type { GameCommand, SnapshotMessage } from "./protocol";

export interface StructurePorts {
  readonly selection: SelectionStore;
  readonly latest: () => SnapshotMessage | undefined;
  readonly submit: (commands: readonly GameCommand[]) => void;
}
