import type { Cdp } from "./cdp.ts";
import { evaluate, sleep } from "./page.ts";
import { mouse, placedSlabs, sweepPoints, type Point } from "./slabs.ts";

export interface Shape {
  readonly steps: number;
  readonly stepPx: number;
  readonly minTiles: number;
}

export interface Cell {
  readonly x: number;
  readonly y: number;
}

export interface Stroke {
  readonly tiles: number;
  readonly laid: readonly Cell[];
  readonly readout: string | null;
  readonly readouts: readonly (string | null)[];
}

export const SMOOTH: Shape = { steps: 20, stepPx: 6, minTiles: 3 };
export const ONE_FAST_MOVE: Shape = { steps: 1, stepPx: 200, minTiles: 4 };
export const MOVE_SETTLE_MS = 40;
const ARRIVAL_MS = 400;
const SEARCH_BUDGET_MS = 60000;
export const DOWN: Point = { x: 0, y: 1 };
const DIRECTIONS: readonly Point[] = [DOWN, { x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: -1 }];
const READ_LABEL = `(() => {
  const label = document.querySelector(".ui-placement-label");
  return label && !label.hidden ? label.textContent : null;
})()`;

export async function readLabel(page: Cdp): Promise<string | null> {
  return ((await evaluate(page, READ_LABEL)) as string | null | undefined) ?? null;
}

export async function dragPath(page: Cdp, from: Point, path: readonly Point[]): Promise<Stroke> {
  const before = (await placedSlabs(page)).length;
  await mouse(page, "mouseMoved", from);
  await mouse(page, "mousePressed", from, { button: "left", clickCount: 1 });
  let readout: string | null = null;
  const readouts: (string | null)[] = [];
  for (const at of path) {
    await mouse(page, "mouseMoved", at, { button: "left", buttons: 1 });
    await sleep(MOVE_SETTLE_MS);
    const seen = await readLabel(page);
    readouts.push(seen);
    readout = seen ?? readout;
  }
  await mouse(page, "mouseReleased", path.at(-1) ?? from, { button: "left", clickCount: 1 });
  await sleep(ARRIVAL_MS);
  const laid = (await placedSlabs(page)).slice(before);
  return { tiles: laid.length, laid, readout, readouts };
}

export function pathAlong(from: Point, direction: Point, shape: Shape): Point[] {
  return Array.from({ length: shape.steps }, (_, index) => ({
    x: from.x + direction.x * (index + 1) * shape.stepPx,
    y: from.y + direction.y * (index + 1) * shape.stepPx,
  }));
}

export async function paintOneStroke(page: Cdp, shape: Shape): Promise<Stroke | undefined> {
  const giveUpAt = Date.now() + SEARCH_BUDGET_MS;
  for (const from of sweepPoints()) {
    for (const direction of DIRECTIONS) {
      if (Date.now() > giveUpAt) return undefined;
      const stroke = await dragPath(page, from, pathAlong(from, direction, shape));
      if (stroke.tiles >= shape.minTiles) return stroke;
    }
  }
  return undefined;
}
