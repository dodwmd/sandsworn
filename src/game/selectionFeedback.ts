import type { Scene } from "@babylonjs/core/scene";
import { createDestinationMarker } from "../render/destinationMarker";
import { createSelectionLayer, type RingPosition } from "../render/selectionLayer";
import { createStructureFrame } from "../render/structureFrame";
import type { UnitCommand } from "../ui/commands";
import type { Dispose } from "../ui/dom";
import type { SelectionStore } from "../ui/selectionStore";
import type { FrameView } from "./interp";
import type { SnapshotMessage } from "./protocol";
import type { ShapeResolver } from "./shapeResolver";
import { livingSelection, selectedFootprint } from "./structureSelection";

export interface SelectionFeedbackSource {
  readonly scene: Scene;
  readonly selection: SelectionStore;
  readonly shapeOf: ShapeResolver;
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
  const frame = createStructureFrame(source.scene);
  const marker = createDestinationMarker(source.scene);
  let pruned: SnapshotMessage | undefined;
  const dropTheDead = (snapshot: SnapshotMessage): void => {
    if (snapshot === pruned) return;
    pruned = snapshot;
    source.selection.set(livingSelection(snapshot, source.selection.current));
  };
  return {
    step(deltaSeconds) {
      const snapshot = source.latest();
      if (snapshot) dropTheDead(snapshot);
      const area =
        snapshot && selectedFootprint(snapshot, source.selection.current, source.shapeOf);
      if (area) frame.show(area);
      else frame.hide();
      const unitIds = area ? [] : source.selection.current;
      rings.sync(unitIds, source.frame()?.positions ?? NO_POSITIONS);
      marker.step(deltaSeconds);
    },
    ordered(command) {
      if ("x" in command) marker.flash(command.x, command.y);
    },
    dispose() {
      rings.dispose();
      frame.dispose();
      marker.dispose();
    },
  };
}
