import type { Scene } from "@babylonjs/core/scene";
import { createLegMarkers, type LegMarkers } from "../render/legMarkers";
import type { Position } from "./interp";
import { buildLegPaths, type LegPaths } from "./legPaths";
import type { SnapshotMessage } from "./protocol";

export interface LegFeedback {
  step(
    snapshot: SnapshotMessage | undefined,
    units: readonly number[],
    positions: ReadonlyMap<number, Position> | undefined,
  ): void;
  dispose(): void;
}

const NO_PATHS: LegPaths = { paths: [], stopCount: 0 };

function snapshotPositions(snapshot: SnapshotMessage): Map<number, Position> {
  const { id, x, y } = snapshot.entities;
  const positions = new Map<number, Position>();
  id.forEach((entityId, at) => {
    positions.set(entityId, { x: x[at], y: y[at] });
  });
  return positions;
}

function draw(markers: LegMarkers, found: LegPaths, at: ReadonlyMap<number, Position>): void {
  markers.begin(found.stopCount);
  for (const { unit, stops } of found.paths) {
    const start = at.get(unit);
    if (!start) continue;
    markers.path(start.x, start.y);
    for (const stop of stops) {
      const goal = stop.target < 0 ? stop : at.get(stop.target);
      if (goal) markers.stop(goal.x, goal.y, stop.ring);
    }
  }
  markers.end();
}

export function createLegFeedback(scene: Scene): LegFeedback {
  const markers = createLegMarkers(scene);
  let builtFor: SnapshotMessage | undefined;
  let builtUnits: readonly number[] = [];
  let found = NO_PATHS;
  let fallback: Map<number, Position> | undefined;
  let drawn = false;
  return {
    step(snapshot, units, positions) {
      if (snapshot !== builtFor || units !== builtUnits) {
        found = snapshot ? buildLegPaths(snapshot.hud.queuedLegs, units) : NO_PATHS;
        fallback = undefined;
        builtFor = snapshot;
        builtUnits = units;
      }
      if (found.stopCount === 0 && !drawn) return;
      if (snapshot && !positions) fallback ??= snapshotPositions(snapshot);
      draw(markers, found, positions ?? fallback ?? new Map<number, Position>());
      drawn = found.stopCount > 0;
    },
    dispose() {
      markers.dispose();
    },
  };
}
