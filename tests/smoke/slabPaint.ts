import type { Cdp } from "./cdp.ts";
import { evaluate, sleep } from "./page.ts";
import { escape, mouse, pressButton, SLAB_LABEL } from "./slabs.ts";
import {
  MOVE_SETTLE_MS,
  ONE_FAST_MOVE,
  paintOneStroke,
  readLabel,
  SMOOTH,
  type Cell,
} from "./strokes.ts";

const REASON_HOVER = { x: [140, 260, 380, 500], y: [110, 220, 330, 440] };
const REASONS = /touch existing concrete|bare rock|Already concrete|Off the edge|Not enough glint/;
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
