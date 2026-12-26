import type { EntityLayer } from "../render/entityLayer";
import { ArrivalClock } from "./arrivalClock";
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
  const clock = new ArrivalClock();
  const unsubscribe = source.onSnapshot((snapshot) => {
    if (latest && snapshot.tick <= latest.tick) return;
    clock.arrive();
    latest = snapshot;
    buffer.push(snapshot);
  });
  return {
    step(deltaSeconds) {
      clock.advance(deltaSeconds);
      if (!latest) return;
      layer.sync(snapshotToRenderEntities(latest, buffer.view(clock.alpha())), latest.tick);
    },
    latest: () => latest,
    dispose: unsubscribe,
  };
}
