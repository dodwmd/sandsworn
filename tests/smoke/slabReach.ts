import type { Cdp } from "./cdp.ts";
import { keepingProblems, requireBattle } from "./battleEnded.ts";
import { evaluate, sleep } from "./page.ts";
import { escape, mouse, pressButton, SLAB_LABEL, sweepPoints, type Point } from "./slabs.ts";
import { dragPath, DOWN, pathAlong, SMOOTH, type Stroke } from "./strokes.ts";

const MAX_REACH_ATTEMPTS = 8;
const LABEL_SETTLE_MS = 160;
const FRAME_SETTLE_MS = 250;
const PAINTED = /^(\d+) slab tiles?: \d+ glint$/;

const SIDEBAR_LEFT = `(() => {
  const lefts = [...document.querySelectorAll('#ui section[aria-label="Structures"]')].map((s) => s.getBoundingClientRect().left);
  return lefts.length > 0 ? Math.min(...lefts) : null;
})()`;

const OVER_STRUCTURES_PANEL = `(() => {
  const panel = document.querySelector('#ui section[aria-label="Structures"]');
  if (!panel) return null;
  const box = panel.getBoundingClientRect();
  return { x: Math.round(box.left + 40), y: Math.round(box.top + box.height / 2) };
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

function throughSidebar(from: Point, sidebar: Point): Point[] {
  return [...pathAlong(from, DOWN, SMOOTH), sidebar];
}

const isPoint = (value: unknown): value is Point =>
  typeof value === "object" &&
  value !== null &&
  Number.isFinite((value as Point).x) &&
  Number.isFinite((value as Point).y);

const NO_PANEL = "the Structures panel was not found, so the slab sidebar checks could not run";

async function strokeThroughSidebar(page: Cdp, sidebar: Point): Promise<Stroke | undefined> {
  for (const from of sweepPoints().reverse().slice(0, MAX_REACH_ATTEMPTS)) {
    await requireBattle(page);
    const stroke = await dragPath(page, from, throughSidebar(from, sidebar), FRAME_SETTLE_MS);
    const beforeJump = stroke.readouts.at(-2) ?? null;
    if (paintedCount(beforeJump) > 0) return stroke;
  }
  return undefined;
}

async function sidebarProblems(page: Cdp): Promise<string[]> {
  const sidebar = await evaluate(page, OVER_STRUCTURES_PANEL);
  if (!isPoint(sidebar)) return [NO_PANEL];
  const stroke = await strokeThroughSidebar(page, sidebar);
  if (!stroke) return ["a slab stroke ending over the sidebar could not be exercised"];
  const visibleTiles = paintedCount(stroke.readouts.at(-2) ?? null);
  const problems: string[] = [];
  if (stroke.tiles !== visibleTiles) {
    problems.push(
      `a slab stroke dragged over the sidebar laid ${String(stroke.tiles)} tiles, ${String(visibleTiles)} were under the cursor on the map`,
    );
  }
  if (stroke.labelSpots.at(-1) !== stroke.labelSpots.at(-2)) {
    problems.push("the placement label followed the cursor onto the sidebar");
  }
  return problems;
}

async function labelClear(page: Cdp, at: Point): Promise<string> {
  await mouse(page, "mouseMoved", at);
  await sleep(LABEL_SETTLE_MS);
  return String(await evaluate(page, LABEL_IS_CLEAR));
}

async function labelProblems(page: Cdp): Promise<string[]> {
  const left = await evaluate(page, SIDEBAR_LEFT);
  if (typeof left !== "number" || !Number.isFinite(left)) return [NO_PANEL];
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
  const found: string[] = [];
  const problems = await keepingProblems(found, async () => {
    found.push(...(await sidebarProblems(page)));
    found.push(...(await labelProblems(page)));
  });
  await escape(page);
  return problems;
}
