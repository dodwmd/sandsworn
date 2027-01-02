import { ONE, fromInt, toInt } from "./fixed";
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

function centreOf(cell: MarkedCell, cellSize: number): Detector {
  const half = Math.floor((cellSize * ONE) / 2);
  return { x: fromInt(cell.x * cellSize) + half, y: fromInt(cell.y * cellSize) + half };
}

function withinRange(centre: Detector, detector: Detector, range: number): boolean {
  const dx = centre.x - detector.x;
  const dy = centre.y - detector.y;
  return dx * dx + dy * dy <= range * range;
}

export function detectedDisturbance(
  world: World,
  player: number,
  tileVisible?: TileVisible,
): MarkedCell[] {
  const detectors = detectorsOf(world, player);
  const { range, cellSize } = world.disturbance.settings;
  return world.disturbance.marked().filter((cell) => {
    const centre = centreOf(cell, cellSize);
    return (
      tileVisible?.(toInt(centre.x), toInt(centre.y)) === true ||
      detectors.some((detector) => withinRange(centre, detector, range))
    );
  });
}
