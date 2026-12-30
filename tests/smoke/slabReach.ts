import type { Cdp } from "./cdp.ts";
import { evaluate, sleep } from "./page.ts";
import { escape, mouse, pressButton, SLAB_LABEL, sweepPoints, type Point } from "./slabs.ts";
import { dragPath, DOWN, pathAlong, SMOOTH, type Stroke } from "./strokes.ts";

const SIDEBAR_JUMP_X = 1240;
const SEARCH_BUDGET_MS = 45000;
const LABEL_SETTLE_MS = 160;
const PAINTED = /^(\d+) slab tiles?: \d+ glint$/;

const SIDEBAR_LEFT = `(() => {
  const lefts = [...document.querySelectorAll('#ui section[aria-label="Structures"]')].map((s) => s.getBoundingClientRect().left);
  return Math.min(...lefts);
})()`;

const LABEL_IS_CLEAR = `(() => {
  const label = document.querySelector(".ui-placement-label");
  if (!label || label.hidden) return "hidden";
  const game = [...document.querySelectorAll("canvas")].sort(
    (a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight,
  )[0];
  const box = label.getBoundingClientRect();
  const corners = [
    [box.left + 1, box.top + 1],
    [box.right - 2, box.top + 1],
    [box.left + 1, box.bottom - 2],
    [box.right - 2, box.bottom - 2],
  ];
  return corners.every(([x, y]) => document.elementFromPoint(x, y) === game) ? "clear" : "covered";
})()`;

function paintedCount(readout: string | null): number {
  const match = readout === null ? null : PAINTED.exec(readout);
  return match ? Number(match[1]) : 0;
}

function throughSidebar(from: Point): Point[] {
  const down = pathAlong(from, DOWN, SMOOTH);
  const end = down[down.length - 1];
  return [...down, { x: SIDEBAR_JUMP_X, y: end.y }];
}

async function strokeThroughSidebar(page: Cdp): Promise<Stroke | undefined> {
  const giveUpAt = Date.now() + SEARCH_BUDGET_MS;
  for (const from of sweepPoints()) {
    if (Date.now() > giveUpAt) return undefined;
    const stroke = await dragPath(page, from, throughSidebar(from));
    const beforeJump = stroke.readouts.at(-2) ?? null;
    if (paintedCount(beforeJump) > 0) return stroke;
  }
  return undefined;
}

async function sidebarProblems(page: Cdp): Promise<string[]> {
  const stroke = await strokeThroughSidebar(page);
  if (!stroke) return ["a slab stroke ending over the sidebar could not be exercised"];
  const visibleTiles = paintedCount(stroke.readouts.at(-2) ?? null);
  if (stroke.tiles === visibleTiles) return [];
  return [
    `a slab stroke dragged over the sidebar laid ${String(stroke.tiles)} tiles, ${String(visibleTiles)} were under the cursor on the map`,
  ];
}

async function labelClear(page: Cdp, at: Point): Promise<string> {
  await mouse(page, "mouseMoved", at);
  await sleep(LABEL_SETTLE_MS);
  return String(await evaluate(page, LABEL_IS_CLEAR));
}

async function labelProblems(page: Cdp): Promise<string[]> {
  const left = Number(await evaluate(page, SIDEBAR_LEFT));
  const spots: Point[] = [
    { x: left - 6, y: 300 },
    { x: left + 40, y: 690 },
  ];
  const problems: string[] = [];
  for (const spot of spots) {
    const verdict = await labelClear(page, spot);
    if (verdict !== "clear") {
      problems.push(`the placement label at ${String(spot.x)},${String(spot.y)} was ${verdict}`);
    }
  }
  return problems;
}

export async function slabReachProblems(page: Cdp): Promise<string[]> {
  if (!(await pressButton(page, SLAB_LABEL))) return ["the Concrete Slab item is not usable"];
  const problems = [...(await sidebarProblems(page)), ...(await labelProblems(page))];
  await escape(page);
  return problems;
}
