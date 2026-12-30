import type { Cdp } from "./cdp.ts";
import {
  commandAfter,
  glintAmount,
  recordWire,
  sentCommands,
  simTick,
  type Command,
} from "./commandWire.ts";
import { colourAt, minimapColourAt, near } from "./glintPixels.ts";
import { sendControl, sleep } from "./page.ts";
import { click, type Point } from "./screenScan.ts";
import {
  amountOf,
  hover,
  MINIMAP_GLINT_RGB,
  MINIMAP_SAND_RGB,
  SAND_RGB,
  SETTLE_MS,
} from "./tipProbe.ts";

const MINING_SPEED = 4;
const ORDER_WAIT_MS = 3000;
const POLL_MS = 250;
const TICK_BUDGET = 12000;
const WALL_CAP_MS = 240000;
const SETTLE_TICKS = 100;
const MINIMAP_WAIT_MS = 8000;
const PROBE_OFFSETS: Point[] = [
  { x: 0, y: 0 },
  { x: 3, y: 0 },
  { x: -3, y: 0 },
  { x: 0, y: 3 },
  { x: 0, y: -3 },
  { x: 7, y: 7 },
  { x: -7, y: -7 },
];

export interface MiningMap {
  readonly width: number;
}

async function orderedHarvest(page: Cdp, spot: Point): Promise<Command | undefined> {
  await recordWire(page);
  const seen = (await sentCommands(page)).length;
  await click(page, spot, "right");
  return commandAfter(page, seen, "harvest", ORDER_WAIT_MS);
}

async function untilMinimapShows(page: Cdp, cell: Point, rgb: number[]): Promise<boolean> {
  for (let waited = 0; waited < MINIMAP_WAIT_MS; waited += SETTLE_MS) {
    if (near(await minimapColourAt(page, cell), rgb)) return true;
    await sleep(SETTLE_MS);
  }
  return false;
}

async function untilTileEmpty(page: Cdp, tile: number): Promise<string> {
  const start = await simTick(page);
  const began = Date.now();
  while ((await glintAmount(page, tile)) !== 0) {
    const ticks = (await simTick(page)) - start;
    const left = String(await glintAmount(page, tile));
    if (ticks > TICK_BUDGET) return `out of ticks after ${String(ticks)}, ${left} glint left`;
    if (Date.now() - began > WALL_CAP_MS)
      return `sim stalled at ${String(ticks)} ticks in ${String(WALL_CAP_MS)} ms, ${left} glint left`;
    await sleep(POLL_MS);
  }
  return "emptied";
}

async function untilTicksPass(page: Cdp, ticks: number): Promise<void> {
  const target = (await simTick(page)) + ticks;
  const began = Date.now();
  while ((await simTick(page)) < target && Date.now() - began < WALL_CAP_MS) await sleep(POLL_MS);
}

async function sandProbes(page: Cdp, spot: Point): Promise<Point[]> {
  const found: Point[] = [];
  for (const offset of PROBE_OFFSETS) {
    const at = { x: spot.x + offset.x, y: spot.y + offset.y };
    if ((await hover(page, at)) === "Sand") found.push(at);
  }
  return found;
}

async function anyDrawnAsSand(page: Cdp, points: Point[]): Promise<boolean> {
  for (const at of points) if (near(await colourAt(page, at), SAND_RGB)) return true;
  return false;
}

async function emptiedProblems(page: Cdp, spot: Point, cell: Point): Promise<string[]> {
  const problems: string[] = [];
  if (!(await untilMinimapShows(page, cell, MINIMAP_SAND_RGB)))
    problems.push("the minimap still showed the mined-out glint tile");
  await sendControl(page, { type: "control", action: "pause" });
  if (amountOf(await hover(page, spot)) !== undefined)
    problems.push("the tip still gave a glint amount over a mined-out tile");
  const sand = await sandProbes(page, spot);
  if (sand.length === 0) problems.push("the tip never read Sand over the mined-out tile");
  else if (!(await anyDrawnAsSand(page, sand)))
    problems.push("a mined-out glint tile was not drawn as sand");
  return problems;
}

export async function miningProblems(page: Cdp, spot: Point, map: MiningMap): Promise<string[]> {
  const order = await orderedHarvest(page, spot);
  if (order?.x === undefined || order.y === undefined)
    return ["a right click on glint sent no harvest order"];
  const cell = { x: order.x, y: order.y };
  if (!(await untilMinimapShows(page, cell, MINIMAP_GLINT_RGB))) {
    const seen = JSON.stringify(await minimapColourAt(page, cell));
    const tip = await hover(page, spot);
    const left = String(await glintAmount(page, cell.y * map.width + cell.x));
    return [
      `the minimap showed ${seen} at ${JSON.stringify(cell)}, not the glint tile about to be mined (tip ${String(tip)}, ${left} left)`,
    ];
  }
  await sendControl(page, { type: "control", action: "speed", value: MINING_SPEED });
  await sendControl(page, { type: "control", action: "resume" });
  const outcome = await untilTileEmpty(page, cell.y * map.width + cell.x);
  if (outcome !== "emptied")
    return [`the ordered glint tile was not emptied by the sim: ${outcome}`];
  await untilTicksPass(page, SETTLE_TICKS);
  return emptiedProblems(page, spot, cell);
}
