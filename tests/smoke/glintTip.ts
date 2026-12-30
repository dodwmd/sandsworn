import { readFileSync } from "node:fs";
import type { Cdp } from "./cdp.ts";
import { simTick, recordWire } from "./commandWire.ts";
import { miningProblems } from "./glintMining.ts";
import { evaluate, sendControl, sleep } from "./page.ts";
import { click, drag, scan, type Point } from "./screenScan.ts";
import { colourAt, near } from "./glintPixels.ts";
import { amountOf, GLINT_RGB, hover, readTip, rect, SETTLE_MS } from "./tipProbe.ts";

const LEVEL = "src/data/levels/level-01.json";
const FOG_RGB = [0, 0, 0];
const REVEAL_SPEED = 4;
const REVEAL_TICKS = 2400;
const REVEAL_WALL_MS = 240000;
const SHIFT = 8;
const BOX_HALF = { x: 330, y: 200 };
const DRAG_STEP = 40;
const DRAG_SETTLE_MS = 250;
const QUICK_HOVER_MS = 100;
const FAR_CORNER = { x: 40, y: 40 };
const SIZES = [
  { width: 1280, height: 720 },
  { width: 1920, height: 1080 },
];
const PROBE_STEP_PX = 24;
const SIDE_GAPS_PX = [6, 50, 100];
const MAP_GAPS_PX = [6, 30];
const MIN_TIPS_BESIDE_HUD = 4;
const HUD_SELECTORS = ["#ui .ui-side", "#ui .ui-minimap", "#ui .ui-help-toggle", "#ui .ui-speed"];

interface Level {
  playerStart: Point;
  glintFields: Point[];
  map: { width: number; height: number };
}

async function centreCameraOn(page: Cdp, cell: Point, map: Level["map"]): Promise<void> {
  const [left, top, width, height] = await rect(page, "#ui .ui-minimap");
  const at = {
    x: left + ((cell.x + 0.5) * width) / map.width,
    y: top + ((cell.y + 0.5) * height) / map.height,
  };
  await click(page, at, "left");
  await sleep(SETTLE_MS);
}

async function addToSelection(page: Cdp, from: Point, to: Point): Promise<void> {
  const held = { button: "left", buttons: 1, modifiers: SHIFT, clickCount: 1 };
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", ...from, ...held });
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", ...to, ...held });
  await page.send("Input.dispatchMouseEvent", {
    type: "mouseReleased",
    ...to,
    ...held,
    buttons: 0,
  });
  await sleep(SETTLE_MS);
}

function boxAround(centre: Point): { from: Point; to: Point } {
  return {
    from: { x: centre.x - BOX_HALF.x, y: centre.y - BOX_HALF.y },
    to: { x: centre.x + BOX_HALF.x, y: centre.y + BOX_HALF.y },
  };
}

async function selectEveryOwnUnit(page: Cdp, level: Level, centre: Point): Promise<void> {
  const { from, to } = boxAround(centre);
  await centreCameraOn(page, level.playerStart, level.map);
  await click(page, FAR_CORNER, "left");
  await drag(page, from, to);
  await sleep(SETTLE_MS);
  await centreCameraOn(page, level.glintFields[0], level.map);
  await addToSelection(page, from, to);
}

async function fullGlintSpot(page: Cdp): Promise<Point | undefined> {
  const { spots } = await scan(page, GLINT_RGB);
  for (const spot of spots) {
    const shown = amountOf(await hover(page, spot)) ?? 0;
    if (shown > 0 && near(await colourAt(page, spot), GLINT_RGB)) return spot;
  }
  return undefined;
}

async function atFullGlint(page: Cdp): Promise<Point | undefined> {
  if ((await scan(page, GLINT_RGB)).spots.length === 0) return undefined;
  await sendControl(page, { type: "control", action: "pause" });
  const spot = await fullGlintSpot(page);
  if (!spot) await sendControl(page, { type: "control", action: "resume" });
  return spot;
}

async function untilGlintShows(page: Cdp, centre: Point): Promise<Point | undefined> {
  await sendControl(page, { type: "control", action: "speed", value: REVEAL_SPEED });
  await click(page, centre, "right");
  const start = await simTick(page);
  const began = Date.now();
  while ((await simTick(page)) - start < REVEAL_TICKS && Date.now() - began < REVEAL_WALL_MS) {
    const spot = await atFullGlint(page);
    if (spot) return spot;
    await sleep(SETTLE_MS);
  }
  return undefined;
}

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

async function hiddenProblems(page: Cdp, centre: Point): Promise<string[]> {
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
  return points;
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

async function sizedProblems(page: Cdp): Promise<string[]> {
  const problems: string[] = [];
  for (const { width, height } of SIZES) {
    await page.send("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await sleep(SETTLE_MS);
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

async function probeLevel(page: Cdp, level: Level): Promise<string[]> {
  const [width, height] = (await evaluate(page, `[innerWidth, innerHeight]`)) as number[];
  const centre = { x: width * 0.4, y: height * 0.45 };
  await recordWire(page);
  await selectEveryOwnUnit(page, level, centre);
  const spot = await untilGlintShows(page, centre);
  if (!spot) return ["no glint came into sight to hover"];
  const problems = await miningProblems(page, spot, level.map);
  problems.push(...(await hiddenProblems(page, centre)));
  problems.push(...(await sizedProblems(page)));
  return problems;
}

export async function glintTipProblems(page: Cdp): Promise<string[]> {
  const level = JSON.parse(readFileSync(LEVEL, "utf8")) as Level;
  await sendControl(page, { type: "control", action: "resume" });
  try {
    return await probeLevel(page, level);
  } finally {
    await restoreBattle(page);
  }
}
