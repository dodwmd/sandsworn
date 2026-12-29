import type { SelectionStore } from "../ui/selectionStore";
import type { SnapshotMessage } from "./protocol";
import { selectedStructureId } from "./structureSelection";

const GONE_EVENTS: readonly string[] = ["structureSold", "structureDestroyed"];

export interface StructureTracker {
  observe(snapshot: SnapshotMessage): void;
}

function namedAsGone(snapshot: SnapshotMessage, id: number): boolean {
  return snapshot.events.some((event) => GONE_EVENTS.includes(event.type) && event.id === id);
}

export function createStructureTracker(selection: SelectionStore): StructureTracker {
  let previous: SnapshotMessage | undefined;
  return {
    observe(snapshot) {
      const held = previous && selectedStructureId(previous, selection.current);
      previous = snapshot;
      if (held === undefined) return;
      if (namedAsGone(snapshot, held) || selectedStructureId(snapshot, [held]) === undefined) {
        selection.set([]);
      }
    },
  };
}
