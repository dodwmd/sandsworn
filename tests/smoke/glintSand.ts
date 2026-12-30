import type { Cdp } from "./cdp.ts";
import { waitTicks } from "./commandWire.ts";
import { colourAt, minimapColourAt, nearShadeOf } from "./glintPixels.ts";
import { pause, resumeAtMiningSpeed } from "./glintHarvest.ts";
import type { Point } from "./screenScan.ts";
import { centrePixel, hover, MINIMAP_SAND_RGB, SAND_RGB } from "./tipProbe.ts";

const FREE_BUDGET = { ticks: 60, wallMs: 60000 };
const FREE_TRIES = 12;
const PROBE_OFFSETS: Point[] = [
  { x: 0, y: 0 },
  { x: 3, y: 0 },
  { x: -3, y: 0 },
  { x: 0, y: 3 },
  { x: 0, y: -3 },
  { x: 7, y: 7 },
  { x: -7, y: -7 },
];

interface Reading {
  readonly tips: string[];
  readonly sandColours: boolean;
  readonly minimap: number[];
}

async function sandTippedProbes(
  page: Cdp,
  centre: Point,
): Promise<{ at: Point[]; tips: string[] }> {
  const at: Point[] = [];
  const tips: string[] = [];
  for (const offset of PROBE_OFFSETS) {
    const point = { x: centre.x + offset.x, y: centre.y + offset.y };
    const tip = await hover(page, point);
    tips.push(`${String(offset.x)},${String(offset.y)}:${String(tip)}`);
    if (tip === "Sand") at.push(point);
  }
  return { at, tips };
}

async function anyDrawnAsSand(page: Cdp, points: readonly Point[]): Promise<boolean> {
  for (const point of points) if (nearShadeOf(await colourAt(page, point), SAND_RGB)) return true;
  return false;
}

async function read(page: Cdp, centre: Point, cell: Point): Promise<Reading> {
  const probes = await sandTippedProbes(page, centre);
  return {
    tips: probes.tips,
    sandColours: await anyDrawnAsSand(page, probes.at),
    minimap: await minimapColourAt(page, cell),
  };
}

const settled = (reading: Reading): boolean =>
  reading.tips.some((tip) => tip.endsWith(":Sand")) &&
  reading.sandColours &&
  nearShadeOf(reading.minimap, MINIMAP_SAND_RGB);

function describeReading(cell: Point, reading: Reading): string {
  return `the mined-out tile ${JSON.stringify(cell)} did not settle as sand: tips [${reading.tips.join(" ")}], sand colour at a sand-tipped probe ${String(reading.sandColours)}, minimap ${JSON.stringify(reading.minimap)}`;
}

export async function emptiedProblems(page: Cdp, cell: Point): Promise<string[]> {
  const centre = await centrePixel(page);
  let reading = await read(page, centre, cell);
  for (let tries = 0; !settled(reading) && tries < FREE_TRIES; tries++) {
    await resumeAtMiningSpeed(page);
    await waitTicks(page, FREE_BUDGET, () => Promise.resolve(false));
    await pause(page);
    reading = await read(page, centre, cell);
  }
  return settled(reading) ? [] : [describeReading(cell, reading)];
}
