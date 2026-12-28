import { FACTION_PALETTE, NEUTRAL_COLOR } from "../render/meshes";
import { LOCAL_PLAYER } from "../shared/localPlayer";
import { element, type Dispose } from "../ui/dom";
import { renderMinimap, type Point } from "../ui/minimap";
import { bindMinimapClick } from "../ui/minimapClick";
import type { LevelTerrain } from "./levelTerrain";
import { ownerFromWire, type SnapshotMessage } from "./protocol";

export interface BattleMinimap {
  update(snapshot: SnapshotMessage): void;
  setVis(vis: Uint8Array): void;
  dispose: Dispose;
}

const BYTE_MAX = 255;
const toByteColor = ([r, g, b]: readonly [number, number, number]): readonly [
  number,
  number,
  number,
] => [Math.round(r * BYTE_MAX), Math.round(g * BYTE_MAX), Math.round(b * BYTE_MAX)];
const OWNER_COLORS = [...FACTION_PALETTE, NEUTRAL_COLOR].map(toByteColor);
const NEUTRAL_SLOT = OWNER_COLORS.length - 1;

const neutralToSlot = (owner: number): number =>
  owner < 0 ? NEUTRAL_SLOT : owner % FACTION_PALETTE.length;

function minimapEntities(
  snapshot: SnapshotMessage,
): { cellX: number; cellY: number; owner: number }[] {
  const { id, x, y, owner } = snapshot.entities;
  return Array.from(id, (_, row) => ({
    cellX: Math.floor(x[row]),
    cellY: Math.floor(y[row]),
    owner: neutralToSlot(ownerFromWire(owner[row])),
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
  const image = context.createImageData(size.width, size.height);
  host.append(canvas);
  const lifetime = new AbortController();
  canvas.addEventListener(
    "contextmenu",
    (event) => {
      event.preventDefault();
    },
    { signal: lifetime.signal },
  );
  const stopClicks = bindMinimapClick(canvas, { map: size, minimap: size }, onCell);
  let drawnTick = -1;
  let latest: SnapshotMessage | undefined;
  let visOverride: Uint8Array | undefined;
  const draw = (snapshot: SnapshotMessage): void => {
    drawnTick = snapshot.tick;
    image.data.set(
      renderMinimap({
        map: size,
        size,
        terrain: level.terrain,
        fog: visOverride ?? snapshot.vis,
        entities: minimapEntities(snapshot),
        viewerOwner: LOCAL_PLAYER,
        ownerColors: OWNER_COLORS,
      }),
    );
    context.putImageData(image, 0, 0);
  };
  return {
    update(snapshot) {
      latest = snapshot;
      if (snapshot.tick !== drawnTick) draw(snapshot);
    },
    setVis(vis) {
      visOverride = vis;
      if (latest) draw(latest);
    },
    dispose() {
      stopClicks();
      lifetime.abort();
      canvas.remove();
    },
  };
}
