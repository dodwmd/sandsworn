import type { Cdp } from "./cdp.ts";
import { presentOwnIds, sendCommands, tilesOf, waitTicks } from "./commandWire.ts";
import { colourAt, minimapColourAt, nearShadeOf } from "./glintPixels.ts";
import { pause, resumeAtMiningSpeed } from "./glintHarvest.ts";
import type { Point } from "./screenScan.ts";
import { centrePixel, hover, MINIMAP_SAND_RGB, SAND_RGB } from "./tipProbe.ts";

const LOCAL_PLAYER = 0;
const CLEAR_BUDGET = { ticks: 600, wallMs: 90000 };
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

const FAR_TILES = 5;

async function restingPlace(
  page: Cdp,
  cell: Point,
  ids: readonly number[],
  base: Point,
): Promise<Point> {
  const tiles = await tilesOf(page);
  for (const id of ids) {
    const at = tiles[String(id)];
    if (at && Math.max(Math.abs(at[0] - cell.x), Math.abs(at[1] - cell.y)) >= FAR_TILES)
      return { x: at[0], y: at[1] };
  }
  return base;
}

export async function emptiedProblems(page: Cdp, cell: Point, base: Point): Promise<string[]> {
  const centre = await centrePixel(page);
  const ids = await presentOwnIds(page, LOCAL_PLAYER);
  const to = await restingPlace(page, cell, ids, base);
  await sendCommands(page, [{ type: "move", unitIds: ids, x: to.x, y: to.y }]);
  await resumeAtMiningSpeed(page);
  const waited = await waitTicks(page, CLEAR_BUDGET, async () =>
    nearShadeOf(await minimapColourAt(page, cell), MINIMAP_SAND_RGB),
  );
  await pause(page);
  const reading = await read(page, centre, cell);
  return settled(reading)
    ? []
    : [
        `${describeReading(cell, reading)} after ${String(waited.ticks)} ticks in ${String(waited.wallMs)} ms`,
      ];
}
