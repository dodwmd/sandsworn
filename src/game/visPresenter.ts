import type { Size } from "../shared/size";
import type { SnapshotMessage } from "./protocol";

export interface VisSink {
  update(vis: Uint8Array): void;
}

export interface VisPresenter {
  readonly step: () => void;
}

export function createVisPresenter(
  latest: () => SnapshotMessage | undefined,
  map: Size,
  sink: VisSink,
): VisPresenter {
  const cells = map.width * map.height;
  let presentedTick = -1;
  return {
    step() {
      const snapshot = latest();
      if (!snapshot || snapshot.tick === presentedTick || snapshot.vis.length !== cells) return;
      presentedTick = snapshot.tick;
      sink.update(snapshot.vis);
    },
  };
}
