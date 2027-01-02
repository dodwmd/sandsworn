import type { Scene } from "@babylonjs/core/scene";
import { createDestinationMarker } from "../render/destinationMarker";
import { createLegMarkers } from "../render/legMarkers";
import { createRallyMarker } from "../render/rallyMarker";
import { createSelectionLayer, type RingPosition } from "../render/selectionLayer";
import { createStructureFrame } from "../render/structureFrame";
import type { UnitCommand } from "../ui/commands";
import type { Dispose } from "../ui/dom";
import type { SelectionStore } from "../ui/selectionStore";
import { legMarkerPoints } from "./legMarkerPoints";
import type { FrameView } from "./interp";
import type { SnapshotMessage } from "./protocol";
import type { ShapeResolver } from "./shapeResolver";
import { selectedFootprint, selectedRally } from "./structureSelection";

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
  const rallyFlag = createRallyMarker(source.scene);
  const legs = createLegMarkers(source.scene);
  return {
    step(deltaSeconds) {
      const snapshot = source.latest();
      const area = snapshot && selectedFootprint(snapshot, source.selection, source.shapeOf);
      if (area) frame.show(area);
      else frame.hide();
      const rally = snapshot && selectedRally(snapshot, source.selection);
      if (rally) rallyFlag.show(rally.x, rally.y);
      else rallyFlag.hide();
      const unitIds = source.selection.units;
      rings.sync(unitIds, source.frame()?.positions ?? NO_POSITIONS);
      legs.show(snapshot ? legMarkerPoints(snapshot, source.selection) : []);
      marker.step(deltaSeconds);
    },
    ordered(command) {
      if ("x" in command) marker.flash(command.x, command.y);
    },
    dispose() {
      rings.dispose();
      frame.dispose();
      marker.dispose();
      rallyFlag.dispose();
      legs.dispose();
    },
  };
}
