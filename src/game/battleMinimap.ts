import type { EntityShape } from "../render/entityShape";
import { FACTION_PALETTE, NEUTRAL_COLOR } from "../render/meshes";
import { LOCAL_PLAYER } from "../shared/localPlayer";
import { element, type Dispose } from "../ui/dom";
import { renderMinimap, type Point } from "../ui/minimap";
import { bindMinimapClick } from "../ui/minimapClick";
import type { ShapeResolver } from "./shapeResolver";
import type { LevelTerrain } from "./levelTerrain";
import { ownerFromWire, type SnapshotMessage } from "./protocol";

export interface BattleMinimap {
  update(snapshot: SnapshotMessage): void;
  setView(corners: readonly Point[]): void;
  setVis(vis: Uint8Array): void;
  setPings(cells: readonly Point[]): void;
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

const UNIT_SPAN = 2;

function markerSpan(shape: EntityShape): { spanW: number; spanH: number } {
  const { footprint } = shape;
  return footprint
    ? { spanW: footprint.w, spanH: footprint.h }
    : { spanW: UNIT_SPAN, spanH: UNIT_SPAN };
}

function minimapEntities(
  snapshot: SnapshotMessage,
  shapeOf: ShapeResolver,
): { cellX: number; cellY: number; owner: number; spanW: number; spanH: number }[] {
  const { id, x, y, owner, def, kind } = snapshot.entities;
  return Array.from(id, (_, row) => {
    const shape = shapeOf(def[row], kind[row]);
    return {
      cellX: Math.floor(x[row]),
      cellY: Math.floor(y[row]),
      owner: neutralToSlot(ownerFromWire(owner[row])),
      ...markerSpan(shape),
    };
  });
}

function samePoints(a: readonly Point[], b: readonly Point[]): boolean {
  return a.length === b.length && a.every((p, i) => p.x === b[i].x && p.y === b[i].y);
}

function contextOf(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const context = canvas.getContext("2d");
  if (!context) throw new Error("the minimap canvas has no 2d context");
  return context;
}

interface PaintView {
  readonly snapshot: SnapshotMessage;
  readonly vis: Uint8Array | undefined;
  readonly viewport: readonly Point[];
  readonly pings: readonly Point[];
}

interface Painter {
  paint(view: PaintView): void;
}

function createPainter(
  canvas: HTMLCanvasElement,
  level: LevelTerrain,
  shapeOf: ShapeResolver,
): Painter {
  const size = { width: level.width, height: level.height };
  const context = contextOf(canvas);
  const image = context.createImageData(size.width, size.height);
  let entitiesTick = -1;
  let entities: ReturnType<typeof minimapEntities> = [];
  return {
    paint({ snapshot, vis, viewport, pings }) {
      if (snapshot.tick !== entitiesTick) {
        entitiesTick = snapshot.tick;
        entities = minimapEntities(snapshot, shapeOf);
      }
      image.data.set(
        renderMinimap({
          map: size,
          size,
          terrain: level.terrain,
          fog: vis ?? snapshot.vis,
          entities,
          viewport,
          pings,
          viewerOwner: LOCAL_PLAYER,
          ownerColors: OWNER_COLORS,
        }),
      );
      context.putImageData(image, 0, 0);
    },
  };
}

export function mountBattleMinimap(
  host: HTMLElement,
  level: LevelTerrain,
  onCell: (cell: Point) => void,
  shapeOf: ShapeResolver,
): BattleMinimap {
  const canvas = element("canvas", "ui-minimap");
  const size = { width: level.width, height: level.height };
  canvas.width = size.width;
  canvas.height = size.height;
  const painter = createPainter(canvas, level, shapeOf);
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
  let viewport: readonly Point[] = [];
  let pings: readonly Point[] = [];
  const draw = (snapshot: SnapshotMessage): void => {
    drawnTick = snapshot.tick;
    painter.paint({ snapshot, vis: visOverride, viewport, pings });
  };
  return {
    update(snapshot) {
      latest = snapshot;
      if (snapshot.tick !== drawnTick) draw(snapshot);
    },
    setView(corners) {
      if (samePoints(viewport, corners)) return;
      viewport = corners.map(({ x, y }) => ({ x, y }));
      if (latest) draw(latest);
    },
    setVis(vis) {
      visOverride = vis;
      if (latest) draw(latest);
    },
    setPings(cells) {
      if (samePoints(pings, cells)) return;
      pings = cells;
      if (latest) draw(latest);
    },
    dispose() {
      stopClicks();
      lifetime.abort();
      canvas.remove();
    },
  };
}
