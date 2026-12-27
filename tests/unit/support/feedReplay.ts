import { createSnapshotFeed } from "../../../src/game/snapshotFeed";
import type { SnapshotMessage } from "../../../src/game/protocol";
import type { EntityLayer } from "../../../src/render/entityLayer";
import { shapeByWireKind } from "./kindShapes";
import { snapshotOfRows } from "./snapshotFixtures";

export interface Replay {
  readonly arrivalsSeconds: readonly number[];
  readonly frameSeconds: number;
  readonly frameOffsetSeconds: number;
}

export function cumulativeSeconds(gapsMs: readonly number[]): number[] {
  const times = [0];
  for (const gap of gapsMs) times.push((times[times.length - 1] ?? 0) + gap / 1000);
  return times;
}

export function replayPositions(replay: Replay): number[] {
  const { arrivalsSeconds, frameSeconds, frameOffsetSeconds } = replay;
  let now = 0;
  const shown: number[] = [];
  const layer: EntityLayer = {
    sync: (entities) => shown.push(entities.x[0] ?? Number.NaN),
    dispose: () => undefined,
  };
  const listeners: ((snapshot: SnapshotMessage) => void)[] = [];
  const feed = createSnapshotFeed(
    {
      onSnapshot: (next) => {
        listeners.push(next);
        return () => undefined;
      },
    },
    layer,
    () => now,
    shapeByWireKind,
  );
  let next = 0;
  const end = (arrivalsSeconds[arrivalsSeconds.length - 1] ?? 0) + frameSeconds;
  for (let frame = frameOffsetSeconds; frame <= end; frame += frameSeconds) {
    while (next < arrivalsSeconds.length && (arrivalsSeconds[next] ?? 0) <= frame) {
      now = arrivalsSeconds[next] ?? 0;
      const snapshot = snapshotOfRows(next + 1, [{ id: 1, x: next, y: 0 }]);
      for (const listener of listeners) listener(snapshot);
      next += 1;
    }
    now = frame;
    feed.step();
  }
  return shown;
}

export function frameSteps(positions: readonly number[], warmupFrames: number): number[] {
  const steps: number[] = [];
  for (let i = warmupFrames + 1; i < positions.length - 1; i++) {
    steps.push((positions[i] ?? 0) - (positions[i - 1] ?? 0));
  }
  return steps;
}
