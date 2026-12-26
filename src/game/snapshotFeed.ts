import type { EntityLayer } from "../render/entityLayer";
import { SnapshotBuffer } from "./interp";
import type { SnapshotMessage } from "./protocol";
import type { SimClient } from "./simClient";
import { snapshotToRenderEntities } from "./snapshotRender";

export type SnapshotSource = Pick<SimClient, "onSnapshot">;

export interface SnapshotFeed {
  step(deltaSeconds: number): void;
  latest(): SnapshotMessage | undefined;
  dispose(): void;
}

export function createSnapshotFeed(source: SnapshotSource, layer: EntityLayer): SnapshotFeed {
  const buffer = new SnapshotBuffer();
  let latest: SnapshotMessage | undefined;
  let sinceArrival = 0;
  let interval = 0;
  const unsubscribe = source.onSnapshot((snapshot) => {
    if (latest && snapshot.tick <= latest.tick) return;
    if (sinceArrival > 0) interval = sinceArrival;
    sinceArrival = 0;
    latest = snapshot;
    buffer.push(snapshot);
  });
  return {
    step(deltaSeconds) {
      sinceArrival += deltaSeconds;
      if (!latest) return;
      const alpha = interval > 0 ? sinceArrival / interval : 1;
      layer.sync(snapshotToRenderEntities(latest, buffer.view(alpha)), latest.tick);
    },
    latest: () => latest,
    dispose: unsubscribe,
  };
}
