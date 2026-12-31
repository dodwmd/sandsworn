import { readFileSync } from "node:fs";
import type { Cdp } from "./cdp.ts";
import { recordWire } from "./commandWire.ts";
import { depletionProblems } from "./glintMining.ts";
import { recordLastSnapshot } from "./lastSnapshot.ts";
import { evaluate, sendControl, sleep } from "./page.ts";
import { click, scan, type Point } from "./screenScan.ts";
import {
  centreCameraOn,
  centrePixel,
  hover,
  readTip,
  rect,
  SETTLE_MS,
  type MapSize,
} from "./tipProbe.ts";

const FOG_RGB = [0, 0, 0];
const DRAG_STEP = 40;
const DRAG_SETTLE_MS = 250;
const QUICK_HOVER_MS = 100;
const FAR_CORNER = { x: 40, y: 40 };
const SIZES = [
  { width: 500, height: 434 },
  { width: 720, height: 434 },
  { width: 1280, height: 720 },
];
const GAPS_PX = [4, 12];
const EDGE_PX = 6;
const MIN_TIPS_BESIDE_HUD = 3;
const HUD_SELECTORS = ["#ui .ui-side", "#ui .ui-minimap", "#ui .ui-help-toggle", "#ui .ui-speed"];
const LEVEL = "src/data/levels/level-01.json";

async function dragFrom(page: Cdp, at: Point): Promise<void> {
  const held = { button: "left", buttons: 1, clickCount: 1 };
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", ...at, ...held });
  await page.send("Input.dispatchMouseEvent", {
    type: "mouseMoved",
    x: at.x + DRAG_STEP,
    y: at.y + DRAG_STEP,
    ...held,
  });
  await sleep(DRAG_SETTLE_MS);
}

async function hiddenProblems(page: Cdp): Promise<string[]> {
  const centre = await centrePixel(page);
  const problems: string[] = [];
  const [left, top, width, height] = await rect(page, "#ui .ui-side");
  if ((await hover(page, { x: left + width / 2, y: top + height / 2 })) !== null)
    problems.push("the tip showed over the HUD");
  const fog = (await scan(page, FOG_RGB)).spots.at(0);
  if (fog && (await hover(page, fog)) !== null) problems.push("the tip showed over fogged ground");
  await dragFrom(page, centre);
  if ((await readTip(page)) !== null)
    problems.push("the tip showed while a box select was being dragged");
  await click(page, FAR_CORNER, "left");
  return problems;
}

const HUD_BOXES = `(() => {
  const boxes = ${JSON.stringify(HUD_SELECTORS)}.map((s) => document.querySelector(s))
    .filter(Boolean).map((n) => n.getBoundingClientRect());
  const tip = document.querySelector('#ui [role="tooltip"]');
  const hit = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  const shown = tip && !tip.hidden ? tip.getBoundingClientRect() : null;
  return shown ? boxes.some((b) => hit(shown, b)) : null;
})()`;

async function probeBesideHud(page: Cdp, at: Point): Promise<boolean | null> {
  await hover(page, at, QUICK_HOVER_MS);
  return (await evaluate(page, HUD_BOXES)) as boolean | null;
}

async function aroundBox(page: Cdp, selector: string): Promise<Point[]> {
  const [left, top, width, height] = await rect(page, selector);
  const midX = left + width / 2;
  const midY = top + height / 2;
  return GAPS_PX.flatMap((gap) => [
    { x: left - gap, y: midY },
    { x: left + width + gap, y: midY },
    { x: midX, y: top - gap },
    { x: midX, y: top + height + gap },
  ]);
}

async function screenEdges(page: Cdp): Promise<Point[]> {
  const [width, height] = (await evaluate(page, "[innerWidth, innerHeight]")) as number[];
  return [
    { x: EDGE_PX, y: height / 2 },
    { x: width - EDGE_PX, y: height / 2 },
    { x: width / 2, y: height - EDGE_PX },
  ];
}

async function probePoints(page: Cdp): Promise<Point[]> {
  const boxes = await Promise.all(HUD_SELECTORS.map((selector) => aroundBox(page, selector)));
  const [width, height] = (await evaluate(page, "[innerWidth, innerHeight]")) as number[];
  const inside = (at: Point): boolean => at.x >= 0 && at.y >= 0 && at.x < width && at.y < height;
  return boxes.flat().filter(inside);
}

const TIP_RECT = `(() => {
  const tip = document.querySelector('#ui [role="tooltip"]');
  if (!tip || tip.hidden) return null;
  const r = tip.getBoundingClientRect();
  return [r.left, r.top, r.width, r.height];
})()`;

const sameRect = (a: number[], b: number[]): boolean => a.every((v, i) => Math.abs(v - b[i]) < 0.5);

async function tipRect(page: Cdp, at: Point): Promise<number[] | null> {
  await hover(page, at);
  return (await evaluate(page, TIP_RECT)) as number[] | null;
}

interface Compared {
  readonly checked: boolean;
  readonly problems: string[];
}

async function afterEdgeProblems(
  page: Cdp,
  label: string,
  anchor: Point,
  previous: Point,
): Promise<Compared> {
  const first = await tipRect(page, anchor);
  if (!first) return { checked: false, problems: [] };
  await tipRect(page, previous);
  const again = await tipRect(page, anchor);
  const where = `${label}: the tip near ${JSON.stringify(anchor)} after the tip furthest right ${JSON.stringify(previous)}`;
  if (!again) return { checked: true, problems: [`${where} did not come back`] };
  const moved = `${where} moved from ${JSON.stringify(first)} to ${JSON.stringify(again)}`;
  return { checked: true, problems: sameRect(first, again) ? [] : [moved] };
}

interface Probed {
  readonly problems: string[];
  readonly shown: number;
  readonly compared: boolean;
}

interface Sweep {
  shown: number;
  anchor?: Point;
  rightmost?: Point;
  problem?: string;
}

async function sweep(page: Cdp, label: string, points: readonly Point[]): Promise<Sweep> {
  const found: Sweep = { shown: 0 };
  for (const at of points) {
    const overlaps = await probeBesideHud(page, at);
    if (overlaps === null) continue;
    found.shown += 1;
    found.anchor ??= at;
    if (!found.rightmost || at.x > found.rightmost.x) found.rightmost = at;
    if (overlaps) {
      found.problem = `${label}: the tip was drawn over a HUD element near ${JSON.stringify(at)}`;
      return found;
    }
  }
  return found;
}

async function probeSize(page: Cdp, label: string): Promise<Probed> {
  const beside = await sweep(page, label, await probePoints(page));
  if (beside.problem) return { shown: beside.shown, problems: [beside.problem], compared: false };
  const { anchor, rightmost } = beside;
  const sequence: Compared =
    anchor && rightmost && rightmost !== anchor
      ? await afterEdgeProblems(page, label, anchor, rightmost)
      : { checked: false, problems: [] };
  const edges = await sweep(page, label, await screenEdges(page));
  return {
    shown: beside.shown + edges.shown,
    compared: sequence.checked,
    problems: [...sequence.problems, ...(edges.problem ? [edges.problem] : [])],
  };
}

async function sizedProblems(page: Cdp, base: Point, map: MapSize): Promise<string[]> {
  const problems: string[] = [];
  let shown = 0;
  let compared = false;
  for (const { width, height } of SIZES) {
    await page.send("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await centreCameraOn(page, base, map);
    const probed = await probeSize(page, `${String(width)}x${String(height)}`);
    problems.push(...probed.problems);
    shown += probed.shown;
    compared ||= probed.compared;
  }
  await page.send("Emulation.clearDeviceMetricsOverride", {});
  await sleep(SETTLE_MS);
  if (shown < MIN_TIPS_BESIDE_HUD)
    problems.push(`only ${String(shown)} tips showed beside the HUD, too few to check`);
  if (!compared) problems.push("no tip could be compared before and after a tip further right");
  return problems;
}

async function restoreBattle(page: Cdp): Promise<void> {
  await sendControl(page, { type: "control", action: "speed", value: 1 });
  await sendControl(page, { type: "control", action: "resume" });
  await click(page, FAR_CORNER, "left");
}

export async function glintTipProblems(page: Cdp): Promise<string[]> {
  const level = JSON.parse(readFileSync(LEVEL, "utf8")) as {
    map: MapSize;
    playerStart: Point;
  };
  await recordWire(page);
  await sendControl(page, { type: "control", action: "resume" });
  if (!(await recordLastSnapshot(page)))
    return ["no snapshot reached the page to base the glint step on"];
  await sendControl(page, { type: "control", action: "pause" });
  try {
    return [
      ...(await depletionProblems(page, level.map, level.playerStart)),
      ...(await hiddenProblems(page)),
      ...(await sizedProblems(page, level.playerStart, level.map)),
    ];
  } finally {
    await restoreBattle(page);
  }
}
