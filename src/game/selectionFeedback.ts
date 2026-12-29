import type { Scene } from "@babylonjs/core/scene";
import { createDestinationMarker } from "../render/destinationMarker";
import { createRallyLayer } from "../render/rallyLayer";
import { createSelectionLayer, type RingPosition } from "../render/selectionLayer";
import type { UnitCommand } from "../ui/commands";
import type { Dispose } from "../ui/dom";
import type { SelectionStore } from "../ui/selectionStore";
import type { FrameView } from "./interp";
import type { SnapshotMessage } from "./protocol";
import { rallyCellsOf } from "./rally";
import { livingOwnUnits } from "./selectionView";

export interface SelectionFeedbackSource {
  readonly scene: Scene;
  readonly selection: SelectionStore;
  latest(): SnapshotMessage | undefined;
  frame(): FrameView | undefined;
}

export interface SelectionFeedback {
  step(deltaSeconds: number): void;
  ordered(command: UnitCommand): void;
  dispose: Dispose;
}

const NO_POSITIONS: ReadonlyMap<number, RingPosition> = new Map<number, RingPosition>();

export function mountSelectionFeedback(source: SelectionFeedbackSource): SelectionFeedback {
  const rings = createSelectionLayer(source.scene);
  const marker = createDestinationMarker(source.scene);
  const flags = createRallyLayer(source.scene);
  let pruned: SnapshotMessage | undefined;
  const dropTheDead = (snapshot: SnapshotMessage): void => {
    if (snapshot === pruned) return;
    pruned = snapshot;
    source.selection.set(livingOwnUnits(snapshot, source.selection.current));
  };
  return {
    step(deltaSeconds) {
      const snapshot = source.latest();
      if (snapshot) dropTheDead(snapshot);
      flags.sync(snapshot ? rallyCellsOf(snapshot, source.selection.current) : []);
      rings.sync(source.selection.current, source.frame()?.positions ?? NO_POSITIONS);
      marker.step(deltaSeconds);
    },
    ordered(command) {
      if ("x" in command) marker.flash(command.x, command.y);
    },
    dispose() {
      rings.dispose();
      marker.dispose();
      flags.dispose();
    },
  };
}
