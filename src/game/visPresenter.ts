import type { MinimapFrame } from "../ui/minimapView";
import { ownerFromWire, type SnapshotMessage } from "./protocol";

interface MapSize {
  readonly width: number;
  readonly height: number;
}

export interface VisContext {
  readonly map: MapSize;
  readonly viewerOwner: number;
  readonly ownerColors: MinimapFrame["ownerColors"];
}

export interface VisSinks {
  readonly fog: { update(vis: Uint8Array): void };
  readonly minimap: { update(frame: MinimapFrame): void };
}

export interface VisPresenter {
  readonly step: () => void;
}

function minimapEntities(snapshot: SnapshotMessage): MinimapFrame["entities"] {
  const { x, y, owner } = snapshot.entities;
  return Array.from(x, (cellX, row) => ({
    cellX: Math.floor(cellX),
    cellY: Math.floor(y[row]),
    owner: ownerFromWire(owner[row]),
  }));
}

export function createVisPresenter(
  latest: () => SnapshotMessage | undefined,
  context: VisContext,
  sinks: VisSinks,
): VisPresenter {
  const cells = context.map.width * context.map.height;
  let presentedTick = -1;
  return {
    step() {
      const snapshot = latest();
      if (!snapshot || snapshot.tick === presentedTick || snapshot.vis.length !== cells) return;
      presentedTick = snapshot.tick;
      sinks.fog.update(snapshot.vis);
      sinks.minimap.update({
        fog: snapshot.vis,
        entities: minimapEntities(snapshot),
        viewerOwner: context.viewerOwner,
        ownerColors: context.ownerColors,
      });
    },
  };
}
