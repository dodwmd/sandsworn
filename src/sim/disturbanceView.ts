import { fromInt } from "./fixed";
import type { MarkedCell } from "./disturbance";
import type { World } from "./world";

type TileVisible = (x: number, y: number) => boolean;

interface Detector {
  readonly x: number;
  readonly y: number;
}

function detectorsOf(world: World, player: number): Detector[] {
  const { store } = world;
  const found: Detector[] = [];
  for (const id of store.alive()) {
    if (store.owner[id] === player) found.push({ x: store.x[id], y: store.y[id] });
  }
  return found;
}

function withinRange(cell: MarkedCell, detector: Detector, range: number): boolean {
  const dx = fromInt(cell.x) - detector.x;
  const dy = fromInt(cell.y) - detector.y;
  return dx * dx + dy * dy <= range * range;
}

export function detectedDisturbance(
  world: World,
  player: number,
  tileVisible?: TileVisible,
): MarkedCell[] {
  const detectors = detectorsOf(world, player);
  const { range } = world.disturbance.settings;
  return world.disturbance
    .marked()
    .filter(
      (cell) =>
        tileVisible?.(cell.x, cell.y) === true ||
        detectors.some((detector) => withinRange(cell, detector, range)),
    );
}
