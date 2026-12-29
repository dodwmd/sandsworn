import type { EntityLayer } from "../render/entityLayer";
import { ArrivalClock } from "./arrivalClock";
import { SnapshotBuffer, type FrameView } from "./interp";
import type { SnapshotMessage } from "./protocol";
import type { ShapeResolver } from "./shapeResolver";
import type { SimClient } from "./simClient";
import { snapshotToRenderEntities } from "./snapshotRender";

export type SnapshotSource = Pick<SimClient, "onSnapshot">;

export interface SnapshotFeed {
  step(): void;
  latest(): SnapshotMessage | undefined;
  frame(): FrameView | undefined;
  dispose(): void;
}

export function createSnapshotFeed(
  source: SnapshotSource,
  layer: EntityLayer,
  now: () => number,
  shapeOf: ShapeResolver,
): SnapshotFeed {
  const buffer = new SnapshotBuffer();
  let latest: SnapshotMessage | undefined;
  let frame: FrameView | undefined;
  const clock = new ArrivalClock();
  const unsubscribe = source.onSnapshot((snapshot) => {
    if (latest && snapshot.tick <= latest.tick) return;
    clock.arrive(now());
    latest = snapshot;
    buffer.push(snapshot);
  });
  return {
    step() {
      if (!latest) return;
      frame = buffer.view(clock.alpha(now()));
      layer.sync(snapshotToRenderEntities(latest, frame, shapeOf), latest.tick);
    },
    latest: () => latest,
    frame: () => frame,
    dispose: unsubscribe,
  };
}
