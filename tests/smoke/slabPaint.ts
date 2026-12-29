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

const STROKE_STEPS = 12;
const STROKE_STEP_PX = 6;
const STROKE_MIN_TILES = 3;
const MOVE_SETTLE_MS = 40;
const ARRIVAL_MS = 400;
const DIRECTIONS: readonly Point[] = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
];
const REASON_HOVER = { x: [140, 260, 380, 500], y: [110, 220, 330, 440] };
const REASONS = /touch existing concrete|bare rock|Already concrete|Off the edge|Not enough glint/;
const READ_LABEL = `(() => {
  const label = document.querySelector(".ui-placement-label");
  return label && !label.hidden ? label.textContent : null;
})()`;

interface Stroke {
  readonly tiles: number;
  readonly readout: string | null;
}

async function readLabel(page: Cdp): Promise<string | null> {
  return ((await evaluate(page, READ_LABEL)) as string | null | undefined) ?? null;
}

async function dragStroke(page: Cdp, from: Point, direction: Point): Promise<Stroke> {
  const before = (await placedSlabs(page)).length;
  await mouse(page, "mouseMoved", from);
  await mouse(page, "mousePressed", from, { button: "left", clickCount: 1 });
  let readout: string | null = null;
  for (let step = 1; step <= STROKE_STEPS; step++) {
    const at = {
      x: from.x + direction.x * step * STROKE_STEP_PX,
      y: from.y + direction.y * step * STROKE_STEP_PX,
    };
    await mouse(page, "mouseMoved", at, { button: "left", buttons: 1 });
    await sleep(MOVE_SETTLE_MS);
    readout = (await readLabel(page)) ?? readout;
  }
  await mouse(page, "mouseReleased", from, { button: "left", clickCount: 1 });
  await sleep(ARRIVAL_MS);
  return { tiles: (await placedSlabs(page)).length - before, readout };
}

async function paintOneStroke(page: Cdp): Promise<Stroke | undefined> {
  for (const from of sweepPoints()) {
    for (const direction of DIRECTIONS) {
      const stroke = await dragStroke(page, from, direction);
      if (stroke.tiles >= STROKE_MIN_TILES) return stroke;
    }
  }
  return undefined;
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

const SCROLL_STRUCTURES_TO_TOP = `(() => {
  const panel = document.querySelector('#ui section[aria-label="Structures"]');
  if (panel) panel.scrollTop = 0;
})()`;

export async function slabPaintProblems(page: Cdp): Promise<string[]> {
  if (!(await pressButton(page, SLAB_LABEL))) return ["the Concrete Slab item is not usable"];
  const problems: string[] = [];
  const stroke = await paintOneStroke(page);
  if (!stroke) problems.push("one press-drag-release did not lay several slab tiles");
  else if (stroke.readout === null || !/slab tiles?: \d+ glint/.test(stroke.readout)) {
    problems.push(`no cost readout while painting (saw ${String(stroke.readout)})`);
  }
  if ((await hoverReason(page)) === undefined) {
    problems.push("hovering an unbuildable slab tile showed no reason beside the cursor");
  }
  await escape(page);
  await evaluate(page, SCROLL_STRUCTURES_TO_TOP);
  return problems;
}
