import { readFileSync } from "node:fs";
import type { Cdp } from "./cdp.ts";
import { recordWire } from "./commandWire.ts";
import { miningProblems } from "./glintMining.ts";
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
  { width: 1280, height: 720 },
  { width: 1920, height: 1080 },
  { width: 1280, height: 434 },
];
const PROBE_STEP_PX = 24;
const SIDE_GAPS_PX = [6, 50, 100];
const MAP_GAPS_PX = [6, 30];
const GUTTER_PX = [2, 6, 10, 14];
const MIN_TIPS_BESIDE_HUD = 4;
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

async function gutters(page: Cdp): Promise<Point[]> {
  const [width, height] = (await evaluate(page, "[innerWidth, innerHeight]")) as number[];
  const points: Point[] = [];
  for (const gap of GUTTER_PX) {
    for (let y = PROBE_STEP_PX; y < height - PROBE_STEP_PX; y += PROBE_STEP_PX) {
      points.push({ x: gap, y }, { x: width - gap, y });
    }
    for (let x = PROBE_STEP_PX; x < width - PROBE_STEP_PX; x += PROBE_STEP_PX) {
      points.push({ x, y: height - gap });
    }
  }
  return points;
}

async function beside(page: Cdp): Promise<Point[]> {
  const [sideLeft] = await rect(page, "#ui .ui-side");
  const [mapLeft, mapTop, mapWidth] = await rect(page, "#ui .ui-minimap");
  const screenHeight = (await evaluate(page, "innerHeight")) as number;
  const points: Point[] = [];
  for (const gap of SIDE_GAPS_PX)
    for (let y = PROBE_STEP_PX; y < screenHeight - PROBE_STEP_PX; y += PROBE_STEP_PX)
      points.push({ x: sideLeft - gap, y });
  for (const gap of MAP_GAPS_PX)
    for (let x = mapLeft; x < mapLeft + mapWidth + PROBE_STEP_PX; x += PROBE_STEP_PX)
      points.push({ x, y: mapTop - gap });
  return [...points, ...(await gutters(page))];
}

async function clearOfHudProblems(page: Cdp, label: string): Promise<string[]> {
  let shown = 0;
  for (const at of await beside(page)) {
    const overlaps = await probeBesideHud(page, at);
    if (overlaps === null) continue;
    shown += 1;
    if (overlaps)
      return [`${label}: the tip was drawn over a HUD element near ${JSON.stringify(at)}`];
  }
  return shown < MIN_TIPS_BESIDE_HUD
    ? [`${label}: only ${String(shown)} tips showed beside the HUD, too few to check`]
    : [];
}

async function sizedProblems(page: Cdp, base: Point, map: MapSize): Promise<string[]> {
  const problems: string[] = [];
  for (const { width, height } of SIZES) {
    await page.send("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await centreCameraOn(page, base, map);
    problems.push(...(await clearOfHudProblems(page, `${String(width)}x${String(height)}`)));
  }
  await page.send("Emulation.clearDeviceMetricsOverride", {});
  await sleep(SETTLE_MS);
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
  await sendControl(page, { type: "control", action: "pause" });
  try {
    return [
      ...(await miningProblems(page, level.map, level.playerStart)),
      ...(await hiddenProblems(page)),
      ...(await sizedProblems(page, level.playerStart, level.map)),
    ];
  } finally {
    await restoreBattle(page);
  }
}
