import type { Cdp } from "./cdp.ts";
import { evaluate, sleep } from "./page.ts";
import {
  escape,
  mouse,
  placedSlabs,
  pressButton,
  SLAB_LABEL,
  sweepPoints,
  type Point,
} from "./slabs.ts";

interface Shape {
  readonly steps: number;
  readonly stepPx: number;
  readonly minTiles: number;
}

const SMOOTH: Shape = { steps: 20, stepPx: 6, minTiles: 3 };
const ONE_FAST_MOVE: Shape = { steps: 1, stepPx: 200, minTiles: 4 };
const MOVE_SETTLE_MS = 40;
const ARRIVAL_MS = 400;
const DIRECTIONS: readonly Point[] = [
  { x: 0, y: 1 },
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: -1 },
];
const REASON_HOVER = { x: [140, 260, 380, 500], y: [110, 220, 330, 440] };
const REASONS = /touch existing concrete|bare rock|Already concrete|Off the edge|Not enough glint/;
const READ_LABEL = `(() => {
  const label = document.querySelector(".ui-placement-label");
  return label && !label.hidden ? label.textContent : null;
})()`;

interface Cell {
  readonly x: number;
  readonly y: number;
}

interface Stroke {
  readonly tiles: number;
  readonly laid: readonly Cell[];
  readonly readout: string | null;
}

async function readLabel(page: Cdp): Promise<string | null> {
  return ((await evaluate(page, READ_LABEL)) as string | null | undefined) ?? null;
}

async function dragStroke(page: Cdp, from: Point, direction: Point, shape: Shape): Promise<Stroke> {
  const before = (await placedSlabs(page)).length;
  await mouse(page, "mouseMoved", from);
  await mouse(page, "mousePressed", from, { button: "left", clickCount: 1 });
  let readout: string | null = null;
  let at = from;
  for (let step = 1; step <= shape.steps; step++) {
    at = {
      x: from.x + direction.x * step * shape.stepPx,
      y: from.y + direction.y * step * shape.stepPx,
    };
    await mouse(page, "mouseMoved", at, { button: "left", buttons: 1 });
    await sleep(MOVE_SETTLE_MS);
    readout = (await readLabel(page)) ?? readout;
  }
  await mouse(page, "mouseReleased", at, { button: "left", clickCount: 1 });
  await sleep(ARRIVAL_MS);
  const laid = (await placedSlabs(page)).slice(before);
  return { tiles: laid.length, laid, readout };
}

async function paintOneStroke(page: Cdp, shape: Shape): Promise<Stroke | undefined> {
  for (const from of sweepPoints()) {
    for (const direction of DIRECTIONS) {
      const stroke = await dragStroke(page, from, direction, shape);
      if (stroke.tiles >= shape.minTiles) return stroke;
    }
  }
  return undefined;
}

function isConnectedPath(cells: readonly Cell[]): boolean {
  return cells.every(
    (cell, index) =>
      index === 0 ||
      Math.abs(cell.x - cells[index - 1].x) + Math.abs(cell.y - cells[index - 1].y) === 1,
  );
}

async function hoverReason(page: Cdp): Promise<string | undefined> {
  for (const x of REASON_HOVER.x) {
    for (const y of REASON_HOVER.y) {
      await mouse(page, "mouseMoved", { x, y });
      await sleep(MOVE_SETTLE_MS * 4);
      const text = await readLabel(page);
      if (text !== null && REASONS.test(text)) return text;
    }
  }
  return undefined;
}

async function fastMoveProblems(page: Cdp): Promise<string[]> {
  const jump = await paintOneStroke(page, ONE_FAST_MOVE);
  if (!jump) return ["press and one fast move did not lay several tiles"];
  if (isConnectedPath(jump.laid)) return [];
  return ["one fast move did not lay a connected line of tiles from the pressed one"];
}

const SCROLL_STRUCTURES_TO_TOP = `(() => {
  const panel = document.querySelector('#ui section[aria-label="Structures"]');
  if (panel) panel.scrollTop = 0;
})()`;

export async function slabPaintProblems(page: Cdp): Promise<string[]> {
  if (!(await pressButton(page, SLAB_LABEL))) return ["the Concrete Slab item is not usable"];
  const problems: string[] = [];
  const stroke = await paintOneStroke(page, SMOOTH);
  if (!stroke) problems.push("one press-drag-release did not lay several slab tiles");
  else if (stroke.readout === null || !/slab tiles?: \d+ glint/.test(stroke.readout)) {
    problems.push(`no cost readout while painting (saw ${String(stroke.readout)})`);
  }
  problems.push(...(await fastMoveProblems(page)));
  if ((await hoverReason(page)) === undefined) {
    problems.push("hovering an unbuildable slab tile showed no reason beside the cursor");
  }
  await escape(page);
  await evaluate(page, SCROLL_STRUCTURES_TO_TOP);
  return problems;
}
