import type { RingPosition } from "../render/selectionLayer";
import type { SelectionStore } from "../ui/selectionStore";
import type { HudLeg, SnapshotMessage } from "./protocol";

const CELL_CENTRE = 0.5;

function targetPosition(snapshot: SnapshotMessage, target: number): RingPosition | undefined {
  const row = snapshot.entities.id.findIndex((id) => id === target);
  return row < 0 ? undefined : { x: snapshot.entities.x[row], y: snapshot.entities.y[row] };
}

function pointOf(snapshot: SnapshotMessage, leg: HudLeg): RingPosition | undefined {
  if (leg.target >= 0) return targetPosition(snapshot, leg.target);
  return { x: leg.x + CELL_CENTRE, y: leg.y + CELL_CENTRE };
}

export function legMarkerPoints(
  snapshot: SnapshotMessage,
  selection: SelectionStore,
): RingPosition[] {
  const selected = new Set(selection.units);
  const seen = new Set<string>();
  const points: RingPosition[] = [];
  for (const leg of snapshot.hud.queuedLegs) {
    const point = selected.has(leg.unit) ? pointOf(snapshot, leg) : undefined;
    if (!point) continue;
    const key = `${String(point.x)},${String(point.y)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    points.push(point);
  }
  return points;
}
