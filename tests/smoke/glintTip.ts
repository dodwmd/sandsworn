import { readFileSync } from "node:fs";
import type { Cdp } from "./cdp.ts";
import { ownersOf, recordWire, sentCommands, simTick, tilesOf, workingIds } from "./commandWire.ts";
import { miningProblems } from "./glintMining.ts";
import { evaluate, sendControl, sleep } from "./page.ts";
import { click, drag, scan, type Point } from "./screenScan.ts";
import { colourAt, near, scanGlint } from "./glintPixels.ts";
import { amountOf, hover, readTip, rect, SAND_RGB, SETTLE_MS } from "./tipProbe.ts";

const LEVEL = "src/data/levels/level-01.json";
const FOG_RGB = [0, 0, 0];
const REVEAL_SPEED = 4;
const REVEAL_TICKS = 2400;
const REVEAL_WALL_MS = 240000;
const DRAG_STEP = 40;
const DRAG_SETTLE_MS = 250;
const QUICK_HOVER_MS = 100;
const REVEAL_BOX = { x: 150, y: 120 };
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

const READ_PANEL = 'document.querySelector("#ui .ui-selection")?.textContent';
const LOCAL_PLAYER = 0;
const CLICK_STEP = 14;
const CLICK_REACH = 4;
const CLICK_SETTLE_MS = 60;

async function panelText(page: Cdp): Promise<string> {
  const text = (await evaluate(page, READ_PANEL)) as string | null | undefined;
  return text ?? "";
}

async function clickHarvesterNear(page: Cdp, middle: Point): Promise<boolean> {
  for (let row = -CLICK_REACH; row <= CLICK_REACH; row++) {
    for (let column = -CLICK_REACH; column <= CLICK_REACH; column++) {
      await click(
        page,
        { x: middle.x + column * CLICK_STEP, y: middle.y + row * CLICK_STEP },
        "left",
      );
      await sleep(CLICK_SETTLE_MS);
      if (/harvester/i.test(await panelText(page))) return true;
    }
  }
  return false;
}

async function ownWorkingTiles(page: Cdp): Promise<[number, number][]> {
  const owners = await ownersOf(page);
  const tiles = await tilesOf(page);
  return (await workingIds(page))
    .filter((id) => owners[String(id)] === LOCAL_PLAYER)
    .map((id) => tiles[String(id)])
    .filter((tile) => tile !== undefined);
}

async function selectNearWorker(page: Cdp, level: Level): Promise<boolean> {
  const tile = (await ownWorkingTiles(page)).at(0);
  if (!tile) return false;
  await centreCameraOn(page, { x: tile[0], y: tile[1] }, level.map);
  const [width, height] = (await evaluate(page, `[innerWidth, innerHeight]`)) as number[];
  const middle = { x: width / 2, y: height / 2 };
  await click(page, FAR_CORNER, "left");
  await drag(
    page,
    { x: middle.x - REVEAL_BOX.x, y: middle.y - REVEAL_BOX.y },
    { x: middle.x + REVEAL_BOX.x, y: middle.y + REVEAL_BOX.y },
  );
  await sleep(SETTLE_MS);
  await centreCameraOn(page, level.glintFields[0], level.map);
  return true;
}

const IDLE_HARVESTER_KEY = { code: "Period", key: ".", windowsVirtualKeyCode: 190 };

async function selectIdleHarvester(page: Cdp): Promise<boolean> {
  await click(page, FAR_CORNER, "left");
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", ...IDLE_HARVESTER_KEY });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", ...IDLE_HARVESTER_KEY });
  await sleep(SETTLE_MS);
  return /harvester/i.test(await panelText(page));
}

async function selectAHarvester(page: Cdp, level: Level): Promise<boolean> {
  await sendControl(page, { type: "control", action: "pause" });
  if (await selectIdleHarvester(page)) {
    await centreCameraOn(page, level.glintFields[0], level.map);
    return true;
  }
  const [width, height] = (await evaluate(page, `[innerWidth, innerHeight]`)) as number[];
  const middle = { x: width / 2, y: height / 2 };
  for (const tile of await ownWorkingTiles(page)) {
    await centreCameraOn(page, { x: tile[0], y: tile[1] }, level.map);
    if (await clickHarvesterNear(page, middle)) {
      await centreCameraOn(page, level.glintFields[0], level.map);
      return true;
    }
  }
  return false;
}

interface Sighting {
  spot?: Point;
  why: string;
}

async function fullGlintSpot(page: Cdp): Promise<Sighting> {
  const { spots } = await scanGlint(page);
  let why = `${String(spots.length)} glint spots on screen`;
  let poorest: { spot: Point; amount: number } | undefined;
  for (const spot of spots) {
    const tip = await hover(page, spot);
    const colour = await colourAt(page, spot);
    const amount = amountOf(tip) ?? 0;
    if (amount > 0 && !near(colour, SAND_RGB) && amount < (poorest?.amount ?? Infinity))
      poorest = { spot, amount };
    else if (amount === 0)
      why = `${why}; tip ${String(tip)} colour ${JSON.stringify(colour)} at ${JSON.stringify(spot)}`;
  }
  return poorest ? { spot: poorest.spot, why } : { why };
}

async function atFullGlint(page: Cdp): Promise<Sighting> {
  if ((await scanGlint(page)).spots.length === 0) return { why: "no glint colour on screen" };
  await sendControl(page, { type: "control", action: "pause" });
  const sighting = await fullGlintSpot(page);
  if (!sighting.spot) await sendControl(page, { type: "control", action: "resume" });
  return sighting;
}

async function untilGlintShows(page: Cdp, centre: Point): Promise<Sighting> {
  await sendControl(page, { type: "control", action: "resume" });
  await sendControl(page, { type: "control", action: "speed", value: REVEAL_SPEED });
  await click(page, centre, "right");
  const start = await simTick(page);
  const began = Date.now();
  let last: Sighting = { why: "never looked" };
  while ((await simTick(page)) - start < REVEAL_TICKS && Date.now() - began < REVEAL_WALL_MS) {
    last = await atFullGlint(page);
    if (last.spot) return last;
    await sleep(SETTLE_MS);
  }
  const panel = await evaluate(page, 'document.querySelector("#ui .ui-selection")?.textContent');
  const sent = (await sentCommands(page)).map((command) => command.type).join();
  return {
    why: `${last.why} after ${String((await simTick(page)) - start)} ticks; selection ${String(panel)}; sent ${sent}`,
  };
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
  if (!(await selectNearWorker(page, level)))
    return ["no own unit was working, so none could be sent to scout"];
  const sighting = await untilGlintShows(page, centre);
  if (!sighting.spot) return [`no glint came into sight to hover: ${sighting.why}`];
  if (!(await selectAHarvester(page, level))) return ["no harvester could be selected"];
  const problems = await miningProblems(page, sighting.spot, level.map);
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
