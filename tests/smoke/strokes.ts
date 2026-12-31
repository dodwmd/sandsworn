import type { Cdp } from "./cdp.ts";
import { evaluate, sleep } from "./page.ts";
import { requireBattle } from "./battleEnded.ts";
import { recordWire, sentCommands } from "./commandWire.ts";
import { mouse, sweepPoints, type Point } from "./slabs.ts";

export interface Shape {
  readonly steps: number;
  readonly stepPx: number;
  readonly minTiles: number;
}

export interface Stroke {
  readonly tiles: number;
  readonly readout: string | null;
  readonly readouts: readonly (string | null)[];
  readonly labelSpots: readonly (string | null)[];
}

export const SMOOTH: Shape = { steps: 20, stepPx: 6, minTiles: 3 };
export const ONE_FAST_MOVE: Shape = { steps: 1, stepPx: 200, minTiles: 4 };
export const MOVE_SETTLE_MS = 40;
const ARRIVAL_POLL_MS = 150;
const STABLE_READS = 4;
const MAX_ARRIVAL_READS = 30;
export const MAX_SMOOTH_ATTEMPTS = 14;
export const MAX_FAST_ATTEMPTS = 8;
const SLAB_GLINT = 20;
const GLINT_POLLS = 40;
const GLINT_POLL_MS = 250;
const READ_AVAILABLE = `document.querySelector("#ui .ui-hud-available")?.textContent ?? null`;
export const DOWN: Point = { x: 0, y: 1 };
const DIRECTIONS: readonly Point[] = [DOWN, { x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: -1 }];
const READ_LABEL = `(() => {
  const label = document.querySelector(".ui-placement-label");
  return label && !label.hidden ? label.textContent : null;
})()`;

const READ_LABEL_SPOT = `(() => {
  const label = document.querySelector(".ui-placement-label");
  if (!label || label.hidden) return null;
  const box = label.getBoundingClientRect();
  return Math.round(box.left) + "," + Math.round(box.top);
})()`;

export async function readLabel(page: Cdp): Promise<string | null> {
  return ((await evaluate(page, READ_LABEL)) as string | null | undefined) ?? null;
}

export async function availableGlint(page: Cdp): Promise<number | undefined> {
  const text = await evaluate(page, READ_AVAILABLE);
  const match = typeof text === "string" ? /^Available (\d+)$/.exec(text) : null;
  return match ? Number(match[1]) : undefined;
}

async function awaitGlint(page: Cdp, needed: number): Promise<void> {
  for (let poll = 0; poll < GLINT_POLLS; poll++) {
    const available = await availableGlint(page);
    if (available === undefined || available >= needed) return;
    await sleep(GLINT_POLL_MS);
  }
}

async function sentSlabs(page: Cdp): Promise<number> {
  return (await sentCommands(page)).filter((command) => command.type === "placeSlab").length;
}

async function settledSlabCount(page: Cdp): Promise<number> {
  let last = -1;
  let stable = 0;
  for (let read = 0; read < MAX_ARRIVAL_READS && stable < STABLE_READS; read++) {
    await sleep(ARRIVAL_POLL_MS);
    const count = await sentSlabs(page);
    stable = count === last ? stable + 1 : 0;
    last = count;
  }
  return last;
}

export async function dragPath(
  page: Cdp,
  from: Point,
  path: readonly Point[],
  settleMs = MOVE_SETTLE_MS,
): Promise<Stroke> {
  await recordWire(page);
  const before = await sentSlabs(page);
  await mouse(page, "mouseMoved", from);
  await mouse(page, "mousePressed", from, { button: "left", clickCount: 1 });
  let readout: string | null = null;
  const readouts: (string | null)[] = [];
  const labelSpots: (string | null)[] = [];
  for (const at of path) {
    await mouse(page, "mouseMoved", at, { button: "left", buttons: 1 });
    await sleep(settleMs);
    const seen = await readLabel(page);
    readouts.push(seen);
    labelSpots.push(((await evaluate(page, READ_LABEL_SPOT)) as string | null) ?? null);
    readout = seen ?? readout;
  }
  await mouse(page, "mouseReleased", path.at(-1) ?? from, { button: "left", clickCount: 1 });
  const tiles = (await settledSlabCount(page)) - before;
  return { tiles, readout, readouts, labelSpots };
}

export function pathAlong(from: Point, direction: Point, shape: Shape): Point[] {
  return Array.from({ length: shape.steps }, (_, index) => ({
    x: from.x + direction.x * (index + 1) * shape.stepPx,
    y: from.y + direction.y * (index + 1) * shape.stepPx,
  }));
}

function attemptsInOrder(limit: number): { from: Point; direction: Point }[] {
  return sweepPoints()
    .flatMap((from) => DIRECTIONS.map((direction) => ({ from, direction })))
    .slice(0, limit);
}

export async function paintOneStroke(
  page: Cdp,
  shape: Shape,
  limit: number,
): Promise<Stroke | undefined> {
  for (const { from, direction } of attemptsInOrder(limit)) {
    await requireBattle(page);
    await awaitGlint(page, shape.minTiles * SLAB_GLINT);
    const stroke = await dragPath(page, from, pathAlong(from, direction, shape));
    if (stroke.tiles >= shape.minTiles) return stroke;
  }
  return undefined;
}
