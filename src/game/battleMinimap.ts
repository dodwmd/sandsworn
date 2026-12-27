import { renderMinimap, type Point } from "../ui/minimap";
import { bindMinimapClick } from "../ui/minimapClick";
import { element, type Dispose } from "../ui/dom";
import type { LevelTerrain } from "./levelTerrain";
import type { SnapshotMessage } from "./protocol";
import { ownerFromWire } from "./protocol";

export interface BattleMinimap {
  update(snapshot: SnapshotMessage): void;
  dispose: Dispose;
}

type Rgb = readonly [number, number, number];

const OWNER_COLORS: readonly Rgb[] = [
  [90, 170, 255],
  [255, 90, 80],
];
const VIEWER_SEAT = 0;

function minimapEntities(
  snapshot: SnapshotMessage,
): { cellX: number; cellY: number; owner: number }[] {
  const { id, x, y, owner } = snapshot.entities;
  return Array.from(id, (_, row) => ({
    cellX: Math.floor(x[row]),
    cellY: Math.floor(y[row]),
    owner: ownerFromWire(owner[row]),
  }));
}

function contextOf(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const context = canvas.getContext("2d");
  if (!context) throw new Error("the minimap canvas has no 2d context");
  return context;
}

export function mountBattleMinimap(
  host: HTMLElement,
  level: LevelTerrain,
  onCell: (cell: Point) => void,
): BattleMinimap {
  const canvas = element("canvas", "ui-minimap");
  const size = { width: level.width, height: level.height };
  canvas.width = size.width;
  canvas.height = size.height;
  const context = contextOf(canvas);
  host.append(canvas);
  const stopClicks = bindMinimapClick(canvas, { map: size, minimap: size }, onCell);
  let drawnTick = -1;
  return {
    update(snapshot) {
      if (snapshot.tick === drawnTick) return;
      drawnTick = snapshot.tick;
      const image = context.createImageData(size.width, size.height);
      image.data.set(
        renderMinimap({
          map: size,
          size,
          terrain: level.terrain,
          fog: snapshot.vis,
          entities: minimapEntities(snapshot),
          viewerOwner: VIEWER_SEAT,
          ownerColors: OWNER_COLORS,
        }),
      );
      context.putImageData(image, 0, 0);
    },
    dispose() {
      stopClicks();
      canvas.remove();
    },
  };
}
