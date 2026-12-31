import type { Cdp } from "./cdp.ts";
import { evaluate, sleep } from "./page.ts";
import { escape, mouse, pressButton, SLAB_LABEL } from "./slabs.ts";
import { keepingProblems } from "./battleEnded.ts";
import {
  MAX_FAST_ATTEMPTS,
  availableGlint,
  MAX_SMOOTH_ATTEMPTS,
  MOVE_SETTLE_MS,
  ONE_FAST_MOVE,
  paintOneStroke,
  readLabel,
  SMOOTH,
} from "./strokes.ts";

const REASON_HOVER = { x: [140, 260, 380, 500], y: [110, 220, 330, 440] };
const REASONS = /touch existing concrete|bare rock|Already concrete|Off the edge|Not enough glint/;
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

export const SCROLL_STRUCTURES_TO_TOP = `(() => {
  const panel = document.querySelector('#ui section[aria-label="Structures"]');
  if (panel) panel.scrollTop = 0;
})()`;

async function collectStrokeProblems(page: Cdp, problems: string[]): Promise<void> {
  const stroke = await paintOneStroke(page, SMOOTH, MAX_SMOOTH_ATTEMPTS);
  if (!stroke) problems.push("one press-drag-release did not lay several slab tiles");
  else if (stroke.readout === null || !/slab tiles?: \d+ glint/.test(stroke.readout)) {
    problems.push(`no cost readout while painting (saw ${String(stroke.readout)})`);
  }
  if (!(await paintOneStroke(page, ONE_FAST_MOVE, MAX_FAST_ATTEMPTS))) {
    const glint = String(await availableGlint(page));
    problems.push(`press and one fast move did not lay several tiles (Available ${glint} glint)`);
  }
  if ((await hoverReason(page)) === undefined) {
    problems.push("hovering an unbuildable slab tile showed no reason beside the cursor");
  }
}

export async function slabPaintProblems(page: Cdp): Promise<string[]> {
  if (!(await pressButton(page, SLAB_LABEL))) return ["the Concrete Slab item is not usable"];
  const found: string[] = [];
  const problems = await keepingProblems(found, async () => {
    await collectStrokeProblems(page, found);
  });
  await escape(page);
  await evaluate(page, SCROLL_STRUCTURES_TO_TOP);
  return problems;
}
